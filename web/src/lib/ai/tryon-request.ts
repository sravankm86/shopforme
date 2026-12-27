import { buildTryonPartsByVersion, tryonFinalCheck } from './prompt-registry.ts';
import { META_MAX_INPUT_IMAGES } from './meta.ts';
import { tryonImageGuide } from './tryon-history.ts';

// Dec 27 (his words): "the try-on generation should happen on Muse using all the individual pictures... make sure there's
// no quality difference whether I operate it through Muse". The app's try-on job and an assistant's try-on kit both build
// the Muse prompt and the ordered photo list here, so the words and photos are the same either way.

export interface TryonPiece { id: string; category: string; brandName: string | null; color: string; name: string }

/** One line per item in this photo, as the job has always written it. */
export function tryonPieceDesc(layerEdges: { itemId: string; role: string }[], pieceById: Map<string, TryonPiece>) {
  return layerEdges.map((e) => {
    const p = pieceById.get(e.itemId);
    if (!p) throw new Error('Linked garment not found');
    return `- ${p.category} (${e.role}): ${[p.brandName, p.color, p.name].filter(Boolean).join(' ')}`;
  }).join('\n');
}

/** Which layer this photo shows, when the outfit has a warm layer. */
export function tryonLayerNote(hasWarmLayer: boolean, layerLabel: string, warmNames: string, chosenFront: string | null) {
  if (!hasWarmLayer) return '';
  return layerLabel === 'Base'
    ? '\nShow the BASE LAYER outfit only (do not add any outerwear/warm layer).'
    : `\nShow the FULL LAYERED outfit including the warm outer layer worn cleanly over the base pieces.\nThe warm layer (${warmNames || 'outer layer'}) must be clearly visible, ${chosenFront ? `worn ${chosenFront}` : 'worn open or buttoned over the top'}. An image without it is wrong.`;
}

export interface TryonImage<T> { role: 'reference' | 'garment' | 'previous'; label: string; src: T }

/** The Muse prompt and its ordered photos (references, then items, then the last noted attempt), with the guide that
 *  names each photo, counted only over the photos that fit Muse's limit. Photos carry any payload (bytes or a link). */
export function museTryonRequest<T>(o: {
  version: string; pieceDesc: string; layerNote: string; stylingDirection: string | null; wearLines: string[];
  history: string; fixInstruction: string; refs: T[];
  garments: { category: string; brandName: string | null; name: string; src: T | null }[];
  previous: { layer: string; src: T }[];
}) {
  const ph = { inline_data: { mime_type: 'image/jpeg', data: '' } };
  const built = buildTryonPartsByVersion(o.version, {
    pieceDesc: o.pieceDesc, layerNote: o.layerNote, stylingDirection: o.stylingDirection || null,
    wearDirection: o.wearLines.length ? o.wearLines.join('\n') : null, history: o.history || null, fixInstruction: o.fixInstruction,
    refImages: o.refs.map(() => ph), garments: o.garments.map((g) => ({ category: g.category, brandName: g.brandName, name: g.name, image: g.src ? ph : null })), prevImage: null,
  });
  const firstText = built.parts.find((p): p is { text: string } => 'text' in p && typeof p.text === 'string')?.text ?? '';
  const base = [firstText, tryonFinalCheck(built.version, o.refs.length > 0, { wear: o.wearLines.length > 0, history: !!o.history })].filter(Boolean).join('\n\n');
  const images: TryonImage<T>[] = [
    ...o.refs.map((src, idx) => ({ role: 'reference' as const, label: `reference photo ${idx + 1}`, src })),
    ...o.garments.filter((g): g is typeof g & { src: T } => g.src !== null).map((g) => ({ role: 'garment' as const, label: [g.category, g.brandName, g.name].filter(Boolean).join(' ').trim() || 'garment', src: g.src })),
    ...o.previous.map((p) => ({ role: 'previous' as const, label: `previous attempt (${p.layer === 'Warm' ? 'with the warm layer' : 'without the warm layer'})`, src: p.src })),
  ];
  // Same order and limit as selectMetaInputImages: references, then items, then previous attempts.
  const kept = [...images.filter((i) => i.role === 'reference'), ...images.filter((i) => i.role === 'garment'), ...images.filter((i) => i.role === 'previous')].slice(0, META_MAX_INPUT_IMAGES);
  const keptPrev = kept.filter((i) => i.role === 'previous');
  const guide = tryonImageGuide({ references: kept.filter((i) => i.role === 'reference').length, garments: kept.filter((i) => i.role === 'garment').length, previous: keptPrev.length, previousLayers: o.previous.slice(0, keptPrev.length).map((p) => p.layer) });
  return { version: keptPrev.length ? 'tryon-v2.5' : built.version, prompt: guide ? `${base}\n\n${guide}` : base, images, kept, keptPrevious: keptPrev.length };
}
