// Try-on eval (needs a paid key: image models have no free quota).
// setup: generates the reference images in fixtures/tryon/images from cases.json, once.
// run:   renders each case with the shipped try-on prompt, then a vision model scores the render
//        against each garment reference and the person reference.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { toGeminiSchema, costUsd, type GeminiUsage } from '../src/lib/ai/gemini.ts';
import { wearBlock } from '../src/lib/ai/prompt-registry.ts';
import { notedTryonAttempts, tryonHistoryBlock } from '../src/lib/ai/tryon-history.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'fixtures', 'tryon');
const imgDir = join(root, 'images');
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const key = () => process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '';

/** USD per generated image by model and size (pricing page, read 2026-12-20). */
export const IMAGE_PRICES: Record<string, Record<string, number>> = {
  'gemini-3.1-flash-image': { '512': 0.045, '1K': 0.067, '2K': 0.101 },
  'gemini-2.5-flash-image': { '1K': 0.039 },
  'gemini-3-pro-image': { '1K': 0.134, '2K': 0.134 },
};

interface Spec { persons: Record<string, string>; garments: Record<string, string>; cases: { id: string; person: string; garments: string[]; focus: string; /** How it's worn, written as the app writes it (lib/wear.ts wearLines). */ wear?: string[];
  /** tryon-v2.4: earlier noted attempts on the outfit (oldest first) and the current redo's note. */
  history?: { note?: string; tags?: string[]; wear?: string[] }[]; fixNote?: string }[] }
export const spec = (): Spec => JSON.parse(readFileSync(join(root, 'cases.json'), 'utf8'));

type Part = { text?: string; inlineData?: { mimeType?: string; data?: string } };
async function call(model: string, parts: unknown[], generationConfig: Record<string, unknown>) {
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() },
      body: JSON.stringify({ contents: [{ parts }], generationConfig }), signal: AbortSignal.timeout(240_000),
    });
    if (res.ok) return (await res.json()) as { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; usageMetadata?: Record<string, number> };
    last = `${model} ${res.status}: ${(await res.text()).slice(0, 600)}`;
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, 5000 * 2 ** attempt));
  }
  throw new Error(last);
}
const firstImage = (r: Awaited<ReturnType<typeof call>>) => r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
const img = (path: string) => ({ inline_data: { mime_type: 'image/png', data: readFileSync(path).toString('base64') } });
const usageOf = (m: Record<string, number> = {}): GeminiUsage => ({ inputTokens: m.promptTokenCount ?? 0, cachedTokens: 0, outputTokens: m.candidatesTokenCount ?? 0, thoughtTokens: m.thoughtsTokenCount ?? 0, toolTokens: 0, searchQueries: 0 });

/** Generate any missing reference image. Returns how many were made and their estimated cost. */
export async function setupTryonReferences(model: string, size = '1K') {
  const s = spec();
  mkdirSync(imgDir, { recursive: true });
  const todo = [...Object.entries(s.persons).map(([id, p]) => [`person-${id}`, p]), ...Object.entries(s.garments).map(([id, p]) => [`garment-${id}`, p])]
    .filter(([id]) => !existsSync(join(imgDir, `${id}.png`)));
  const made: string[] = [];
  const failed: string[] = [];
  for (const [id, prompt] of todo) {
    try {
      const r = await call(model, [{ text: prompt }], { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: id.startsWith('person') ? '3:4' : '1:1', imageSize: size } });
      const out = firstImage(r);
      if (!out?.data) { failed.push(`${id}: no image`); continue; }
      writeFileSync(join(imgDir, `${id}.png`), Buffer.from(out.data, 'base64'));
      made.push(id);
    } catch (e) {
      failed.push(`${id}: ${String(e).slice(0, 200)}`);
    }
  }
  return { made: made.length, failed, estUsd: made.length * (IMAGE_PRICES[model]?.[size] ?? 0.07) };
}

const JudgeSchema = z.object({
  garments: z.array(z.object({
    garment: z.string(),
    present: z.boolean(),
    hiddenAsWorn: z.boolean().describe('true if the garment is partly or fully hidden by another garment the way it would be when worn (boots under full-length trousers, a tee under a buttoned shirt); judge it only on what shows'),
    color: z.number().int().min(1).max(5).describe('5 = same colour and shade as the reference'),
    patternOrPrint: z.number().int().min(1).max(5).describe('5 = same pattern, print, motif, stripes or texture, same size and placement'),
    shapeAndFit: z.number().int().min(1).max(5).describe('5 = same cut, length, sleeves, collar, buttons, closures'),
    note: z.string(),
  })),
  samePerson: z.boolean().describe('true if the render clearly shows the exact same person as the reference photo (not a different face or a model from a garment photo)'),
  sameIdentity: z.number().int().min(1).max(5).describe('5 = clearly the same child (face, hair, build) or the same mannequin as the person reference'),
  extraOrMissing: z.array(z.string()).describe('garments added that were not asked for, or asked-for garments that are missing; a garment hidden as it would be when worn is not missing'),
  restyledToShow: z.boolean().describe('true if any garment was shortened, cropped, cuffed, tucked or moved so another garment shows more than it would when worn (for example full-length trousers stopping above a boot shaft)'),
  layeringCorrect: z.boolean().describe('outer layers are worn over inner layers sensibly'),
  wearFollowed: z.boolean().describe('true if no "how it is worn" lines were given, or the render follows every one (pose, open or buttoned, sleeves, tuck, hem)'),
  notesFollowed: z.boolean().describe('true if no notes were given, or the render follows the current note and every earlier note that a newer note does not override'),
  realism: z.number().int().min(1).max(5),
});
export type TryonJudgment = z.infer<typeof JudgeSchema>;

/** The same EARLIER ATTEMPTS block the app sends (lib/ai/tryon-history.ts). */
function historyText(c: Spec['cases'][number], pieces: string[]): string {
  if (!c.history?.length) return '';
  const t0 = Date.UTC(2026, 0, 1);
  return tryonHistoryBlock(notedTryonAttempts(c.history.map((h, i) => ({
    createdAt: new Date(t0 + i * 3_600_000),
    inputSnapshot: { fixNote: h.note ?? '', fixTags: h.tags ?? [], wear: h.wear ?? [], pieces: pieces.map((name) => ({ name })) },
  })), 3));
}

export async function runTryonCase(caseId: string, renderModel: string, judgeModel: string, outDir: string, size = '1K') {
  const s = spec();
  const c = s.cases.find((x) => x.id === caseId)!;
  const person = join(imgDir, `person-${c.person}.png`);
  const garments = c.garments.map((g) => ({ id: g, file: join(imgDir, `garment-${g}.png`), desc: s.garments[g] }));
  const missing = [person, ...garments.map((g) => g.file)].filter((f) => !existsSync(f));
  if (missing.length) return { id: caseId, ok: false as const, error: `missing references: ${missing.length}` };
  // Mirrors the shipped try-on prompt (one person reference here instead of three).
  const prompt = 'Generate a natural, realistic full-body editorial photograph of the exact person shown in the first reference photo wearing all of the following garments accurately in natural daylight against a clean warm neutral studio wall:\n' +
    garments.map((g) => `- ${g.id.replace(/-/g, ' ')}`).join('\n') +
    wearBlock(c.wear?.join('\n')) + historyText(c, garments.map((g) => g.id.replace(/-/g, ' '))) +
    (c.fixNote ? `\n\nFIX INSTRUCTIONS (the person's note on the previous attempt):\nUser note: ${c.fixNote}\n` : '');
  const t0 = Date.now();
  const r = await call(renderModel, [{ text: prompt }, img(person), ...garments.map((g) => img(g.file))], { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4', imageSize: size } });
  const out = firstImage(r);
  if (!out?.data) return { id: caseId, ok: false as const, error: `no image (${r.candidates?.[0]?.finishReason ?? 'unknown'})`, ms: Date.now() - t0 };
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `${caseId}--${renderModel}.png`);
  writeFileSync(outPath, Buffer.from(out.data, 'base64'));
  const renderMs = Date.now() - t0;
  const j = await call(judgeModel, [
    { text: [
      'You check virtual try-on images for a clothing app. Be strict and literal.',
      'Image 1 is the try-on render. Image 2 is the person reference.',
      `Images 3 onward are the garment references, in this order: ${garments.map((g, i) => `${i + 3} = ${g.id}`).join(', ')}.`,
      'For each garment, compare the render with its reference: colour and shade, pattern/print/motif/texture (size, spacing, placement), and cut (sleeve length, collar, buttons, closures, length). A wrong shade, a missing or moved motif, different stripe width or wrong sleeve length lowers the score.',
      ...(c.history?.length || c.fixNote ? [`The person left these notes on earlier attempts, oldest first (newest wins on conflict):\n${[...(c.history ?? []).map((h) => [h.tags?.join(', '), h.note].filter(Boolean).join(': ')), ...(c.fixNote ? [c.fixNote] : [])].map((n) => `- ${n}`).join('\n')}\nSet notesFollowed true only if the render follows every note that a newer one does not override.`] : []),
      ...(c.wear?.length ? [`The app asked for it to be worn like this:\n${c.wear.join('\n')}\nSet wearFollowed true only if the render follows every line.`] : []),
      'The outfit should look as it is worn in real life, not like a display of every item: a garment hidden or mostly hidden by another, as it would be when worn, is correct. Set restyledToShow true if anything was shortened or moved to show another garment.',
      'Then judge whether the render shows the same person as the person reference (samePerson: yes/no, true only if face, hair, skin tone, and age clearly match Image 2 and were NOT copied from a garment photo), score sameIdentity 1-5, and list any garment that is missing or added.',
    ].join('\n') },
    { inline_data: { mime_type: out.mimeType || 'image/png', data: out.data } }, img(person), ...garments.map((g) => img(g.file)),
  ], { responseMimeType: 'application/json', responseJsonSchema: toGeminiSchema(JudgeSchema), thinkingConfig: { thinkingLevel: 'low' } });
  const judged = JudgeSchema.parse(JSON.parse(j.candidates?.[0]?.content?.parts?.filter((p) => !('thought' in p)).map((p) => p.text ?? '').join('') || '{}'));
  // A garment hidden as it would be when worn is judged only on what shows; a fully hidden one is not scored.
  const per = judged.garments
    .filter((g) => g.present || !g.hiddenAsWorn)
    .map((g) => (g.present ? (g.color + g.patternOrPrint + g.shapeAndFit) / 3 : 1));
  const fidelity = per.reduce((a, b) => a + b, 0) / (per.length || 1);
  return {
    id: caseId, ok: true as const, focus: c.focus, person: c.person, image: outPath, renderMs,
    garmentFidelity: Math.round(fidelity * 100) / 100,
    pass: fidelity >= 4 && judged.samePerson && judged.sameIdentity >= 4 && judged.extraOrMissing.length === 0 && judged.layeringCorrect && judged.wearFollowed && judged.notesFollowed && !judged.restyledToShow,
    judged,
    renderCostUsd: IMAGE_PRICES[renderModel]?.[size] ?? 0.07,
    judgeCostUsd: costUsd(judgeModel, usageOf(j.usageMetadata)),
  };
}
