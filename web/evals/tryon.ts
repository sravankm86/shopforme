// Try-on eval (needs a paid key: image models have no free quota).
// For each case: render the try-on with the shipped prompt, then a vision model compares the
// render with each garment's reference product photo and with the person reference.
// Reference images live in fixtures/tryon/<case>/ (person.jpg, garment-1.jpg, ...). Use a
// child-size mannequin or a synthetic model, never household photos.
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { toGeminiSchema, costUsd, type GeminiUsage } from '../src/lib/ai/gemini.ts';

const here = dirname(fileURLToPath(import.meta.url));
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const key = () => process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '';

export interface TryonCase { id: string; garments: { name: string; file: string }[]; person: string }

export function loadTryonCases(): TryonCase[] {
  const root = join(here, 'fixtures', 'tryon');
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
    const dir = join(root, d.name);
    const meta = JSON.parse(readFileSync(join(dir, 'case.json'), 'utf8')) as { garments: { name: string; file: string }[] };
    return { id: d.name, person: join(dir, 'person.jpg'), garments: meta.garments.map((g) => ({ ...g, file: join(dir, g.file) })) };
  });
}

const img = (path: string) => ({ inline_data: { mime_type: path.endsWith('.png') ? 'image/png' : 'image/jpeg', data: readFileSync(path).toString('base64') } });

const JudgeSchema = z.object({
  garments: z.array(z.object({
    name: z.string(),
    present: z.boolean(),
    color: z.number().int().min(1).max(5).describe('5 = same colour as the reference photo'),
    patternOrPrint: z.number().int().min(1).max(5).describe('5 = same pattern, print, graphic or texture'),
    shapeAndFit: z.number().int().min(1).max(5).describe('5 = same cut, length, sleeves, collar, closures'),
    note: z.string(),
  })),
  sameBodyAndPose: z.number().int().min(1).max(5).describe('5 = clearly the same person or mannequin as the reference, same proportions'),
  extraOrMissingItems: z.array(z.string()),
  realism: z.number().int().min(1).max(5),
});

async function call(model: string, parts: unknown[], generationConfig: Record<string, unknown>) {
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() },
    body: JSON.stringify({ contents: [{ parts }], generationConfig }), signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`${model} ${res.status}: ${(await res.text()).slice(0, 600)}`);
  return (await res.json()) as { candidates?: { content?: { parts?: { text?: string; inlineData?: { mimeType?: string; data?: string } }[] } }[]; usageMetadata?: Record<string, number> };
}

const usageOf = (m: Record<string, number> = {}): GeminiUsage => ({ inputTokens: m.promptTokenCount ?? 0, cachedTokens: 0, outputTokens: m.candidatesTokenCount ?? 0, thoughtTokens: m.thoughtsTokenCount ?? 0, toolTokens: 0, searchQueries: 0 });

export async function runTryonCase(c: TryonCase, renderModel: string, judgeModel: string, outDir: string) {
  const prompt = 'Generate a natural, realistic full-body editorial photograph of the exact person shown in the first reference photo wearing all of the following garments accurately in natural daylight against a clean warm neutral studio wall:\n' + c.garments.map((g) => `- ${g.name}`).join('\n');
  const t0 = Date.now();
  const r = await call(renderModel, [{ text: prompt }, img(c.person), ...c.garments.map((g) => img(g.file))], { responseModalities: ['IMAGE', 'TEXT'] });
  const part = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part?.inlineData?.data) return { id: c.id, ok: false, error: 'no image returned', ms: Date.now() - t0 };
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `${c.id}-${renderModel}.png`);
  writeFileSync(outPath, Buffer.from(part.inlineData.data, 'base64'));
  const judge = await call(judgeModel, [
    { text: 'Image 1 is a try-on render. Image 2 is the person reference. The remaining images are reference product photos of these garments, in order: ' + c.garments.map((g, i) => `${i + 3}. ${g.name}`).join('; ') + '. Score how faithfully the render reproduces each garment and the person. Be strict: a wrong colour shade, missing print or different sleeve length lowers the score.' },
    { inline_data: { mime_type: 'image/png', data: part.inlineData.data } }, img(c.person), ...c.garments.map((g) => img(g.file)),
  ], { responseMimeType: 'application/json', responseJsonSchema: toGeminiSchema(JudgeSchema) });
  const scores = JudgeSchema.parse(JSON.parse(judge.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '{}'));
  const garmentAvg = scores.garments.reduce((n, g) => n + (g.color + g.patternOrPrint + g.shapeAndFit) / 3, 0) / (scores.garments.length || 1);
  return {
    id: c.id, ok: true, image: outPath, ms: Date.now() - t0, scores, garmentFidelity: Math.round(garmentAvg * 10) / 10,
    renderUsage: usageOf(r.usageMetadata), judgeCostUsd: costUsd(judgeModel, usageOf(judge.usageMetadata)),
  };
}
