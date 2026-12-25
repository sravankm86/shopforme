import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { itemOwners, items, users } from '@/db/schema';
import { generateJson } from '@/lib/ai/gemini';
import { INSPIRE_PROMPT_VERSION, InspireSchema, decodeInspire, inspirePrompt } from '@/lib/ai/inspire';
import { recordAiRun } from '@/lib/ai/telemetry';
import { badRequest, requireAppSession, unauthorized } from '@/lib/session';

const MAX_BYTES = 12 * 1024 * 1024;

/** Dec 25 (Add outfits): read one Inspire photo. Returns a one-line description of the look for the
 *  stylist, and the person's own items that appear in it. The photo is read once and not stored. */
export async function POST(req: NextRequest) {
  const session = await requireAppSession();
  if (!session) return unauthorized();
  let form: FormData;
  try { form = await req.formData(); } catch { return badRequest('Could not read the photo.'); }
  const file = form.get('file');
  const userId = String(form.get('userId') ?? '');
  if (!(file instanceof File) || !file.size) return badRequest('Choose a photo.');
  if (file.size > MAX_BYTES) return badRequest('Photo is too large (max 12 MB).');
  const mimeType = (file.type || 'image/jpeg').toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(mimeType)) return badRequest('Use a JPEG, PNG, WebP or HEIC photo.');
  const db = getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.householdId, session.householdId))).limit(1);
  if (!user) return badRequest('Profile not found.');
  const shared = await db.select({ itemId: itemOwners.itemId }).from(itemOwners).where(eq(itemOwners.userId, userId));
  const sharedIds = shared.map((s) => s.itemId);
  const owned = await db.select({ id: items.id, name: items.name, shortName: items.shortName, category: items.category, layer: items.layer, color: items.color })
    .from(items)
    .where(and(eq(items.householdId, session.householdId), eq(items.stage, 'owned'), eq(items.isRejected, false), sharedIds.length ? or(eq(items.userId, userId), inArray(items.id, sharedIds)) : eq(items.userId, userId)));
  const list = owned.map((o) => ({ id: o.id, name: o.shortName || o.name, category: o.category, layer: o.layer, color: o.color ?? '' }));
  const p = inspirePrompt(list);
  const model = process.env.GEMINI_STYLE_MODEL || 'gemini-3.1-flash-lite';
  const t0 = Date.now();
  try {
    const res = await generateJson({
      model,
      temperature: 0,
      schema: InspireSchema,
      system: p.system,
      prompt: p.prompt,
      inlineImages: [{ mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType, data: Buffer.from(await file.arrayBuffer()).toString('base64') }],
    });
    const out = decodeInspire(res.object, list);
    await recordAiRun({ job: 'inspire_photo', householdId: session.householdId, userId, trigger: 'user', model, promptVersion: INSPIRE_PROMPT_VERSION, usage: res.usage, costUsd: res.costUsd, latencyMs: Date.now() - t0, status: 'ok', inputSnapshot: { itemCount: list.length, matched: out.owned.length } });
    return NextResponse.json(out);
  } catch (err) {
    await recordAiRun({ job: 'inspire_photo', householdId: session.householdId, userId, trigger: 'user', model, promptVersion: INSPIRE_PROMPT_VERSION, latencyMs: Date.now() - t0, status: 'failed', error: err instanceof Error ? err.message.slice(0, 300) : 'failed' });
    return NextResponse.json({ error: 'Could not read that photo. Try another, or describe the look in words.' }, { status: 502 });
  }
}
