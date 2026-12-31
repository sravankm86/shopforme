// Versioned prompt registry so canary rollouts (job_rollout_configs) actually execute
// different prompt code for candidate vs active prompt_version.
import {
  CandidateOutfitsSchema,
  CandidateOutfitsSchemaV2,
  DiscoveryPicksSchema,
  DiscoveryPicksSchemaV2,
  EasyIntakeSchema,
  EasyIntakeSchemaV2,
  WatchlistJudgmentSchema,
  WatchlistJudgmentSchemaV2,
  decodeOutfitsV2,
  discoveryPromptV2,
  discoveryPromptsV1,
  intakePromptV1,
  intakePromptV2,
  normalizeIntake,
  outfitPromptV1,
  outfitPromptV2,
  watchlistPromptV1,
  watchlistPromptV2,
  type DiscoveryInput,
  type IntakeInput,
  type OutfitContextInput,
  type WatchlistInput,
} from './prompts.ts';

export function buildIntakePromptByVersion(version: string, input: IntakeInput) {
  if (version === 'intake-v1') {
    const p = intakePromptV1(input);
    return {
      version: 'intake-v1',
      schema: EasyIntakeSchema,
      system: p.system,
      prompt: p.prompt,
      normalize: (o: unknown) => o as ReturnType<typeof normalizeIntake>,
    };
  }
  const p = intakePromptV2(input);
  return {
    version,
    schema: EasyIntakeSchemaV2,
    system: p.system,
    prompt: p.prompt,
    normalize: normalizeIntake,
  };
}

export function buildOutfitPromptByVersion(
  version: string,
  input: OutfitContextInput,
  opts: {
    perScenario?: number;
    count?: number;
    weather?: 'Hot' | 'Cold' | null;
    anchorItemId?: string | null;
    keepItemIds?: string[];
    skipKinds?: import('./prompts').SkipKind[];
    note?: string | null;
    allowOnceId?: string | null;
  } = {},
) {
  if (version === 'outfits-v1') {
    const p = outfitPromptV1(input);
    return {
      version: 'outfits-v1',
      schema: CandidateOutfitsSchema,
      system: p.system,
      prompt: p.prompt,
      requested: p.ctx.targetScenarios.length,
      anchorBlockedReason: null as string | null,
      anchorBlock: null as import('../empty-generate').AnchorBlock | null,
      decode: (raw: { outfits: { scenarioId: string; name: string; items: { itemId: string; role: 'base' | 'warm' }[] }[] }) =>
        raw.outfits,
    };
  }
  const p = outfitPromptV2(input, opts);
  return {
    version,
    schema: CandidateOutfitsSchemaV2,
    system: p.system,
    prompt: p.prompt,
    requested: p.requested,
    anchorBlockedReason: p.anchorBlockedReason ?? null,
    anchorBlock: p.anchorBlock ?? null,
    decode: (raw: Parameters<typeof decodeOutfitsV2>[0]) => decodeOutfitsV2(raw, p),
  };
}

export function buildWatchlistPromptByVersion(version: string, input: WatchlistInput) {
  if (version === 'watchlist-v1') {
    const p = watchlistPromptV1(input);
    return {
      version: 'watchlist-v1',
      schema: WatchlistJudgmentSchema,
      system: p.system,
      prompt: p.prompt,
      alwaysReturnTwoLooks: true,
      alias: new Map<string, string>(),
      scAlias: new Map<string, string>(),
      layerById: new Map<string, string>(),
    };
  }
  const p = watchlistPromptV2(input);
  return {
    version,
    schema: WatchlistJudgmentSchemaV2,
    system: p.system,
    prompt: p.prompt,
    alwaysReturnTwoLooks: true,
    alias: p.alias,
    scAlias: p.scAlias,
    layerById: p.layerById,
  };
}

export function buildDiscoveryPromptByVersion(
  version: string,
  input: DiscoveryInput & { audience?: string; sizes?: string },
) {
  if (version === 'discovery-v1') {
    const p = discoveryPromptsV1(input);
    return {
      version: 'discovery-v1',
      schema: DiscoveryPicksSchema,
      prompt: p.searchPrompt,
      structureSystem: p.structureSystem,
    };
  }
  return {
    version,
    schema: DiscoveryPicksSchemaV2,
    prompt: discoveryPromptV2(input),
    structureSystem:
      'Convert these shopping research notes into JSON picks. Copy product URLs exactly as written; use null when none is given.',
  };
}

export interface TryonInlineImage {
  inline_data: { mime_type: string; data: string };
}

export type TryonRequestPart = { text: string } | TryonInlineImage;

export interface TryonGarmentInput {
  category: string;
  brandName?: string | null;
  name: string;
  image?: TryonInlineImage | null;
}

export interface TryonPromptInput {
  pieceDesc: string;
  layerNote?: string;
  stylingDirection?: string | null;
  /** Dec 22: how each item is worn, one line each, from enumerated choices only. */
  wearDirection?: string | null;
  /** Dec 23 (tryon-v2.4): notes from the last 3 noted attempts on this outfit (lib/ai/tryon-history.ts). */
  history?: string | null;
  fixInstruction?: string;
  refImages: TryonInlineImage[];
  garments: TryonGarmentInput[];
  prevImage?: TryonInlineImage | null;
}

/** Pose rule shared by every try-on model, so the face can always be checked. */
export const TRYON_POSE_INSTRUCTION =
  'Pose: standing straight and facing the camera, with the head and shoulders turned toward the viewer and the whole face clearly visible, both eyes looking at the camera. Never show the person in profile, from the side, from behind or with the face turned away or hidden.';

/**
 * Dec 23 (Sravan): "The goal is not to show every outfit. The goal is to make sure the outfit shows as
 * it is styled in the real world... if the pant length is set to full, then the pant should be full
 * length, which means it will cover the boots." Muse was cropping or stacking trousers above tall boots
 * to show them. Every try-on carries this rule; the final check repeats it.
 */
export const TRYON_AS_WORN_RULE =
  'Dress the outfit exactly as it would be worn in real life, not as a display of every item. Keep each garment\'s true length, fit and layering from its photo and the lines below. Never shorten, crop, cuff, tuck, push aside or move a garment so another garment shows more. Full-length trousers and jeans fall over the top of boots and shoes and cover the boot shaft; only the toe or front of the foot shows. Trousers sold as ankle, cropped or culotte length stay that length, so the boot shows below them; never lengthen a garment either. A garment that is partly or fully hidden by another, as it would be when worn, is correct.';

/**
 * Dec 31: after the as-worn rule, Muse drew ankle jeans at full length over boots twice, though the
 * name said "Ankle". A flat-lay photo shows no length on a body and a general rule lost to the boot
 * sentence, so a trouser whose name says its length gets its own line in the "How it is worn" block.
 * Dec 31 (2): the line first went next to the garment photo, but Muse gets only the first text part, so it
 * never saw it. It now goes into the main prompt text that every model reads.
 */
const SHORT_LENGTH = /\b(ankle|cropped|crop|culottes?|capris?|7\/8)\b/i;
const LEG_WEAR = /\b(pants?|trousers?|jeans?|denim|culottes?|capris?|chinos?|slacks)\b/i;
export function garmentLengthLine(g: { name?: string | null; category?: string | null }): string {
  const name = g.name ?? '';
  if (!SHORT_LENGTH.test(name) || !LEG_WEAR.test(`${g.category ?? ''} ${name}`)) return '';
  return 'ankle length; both hems end at the ankle bone, above the top of any boot, so the boot shaft shows below them. Never lengthen it to the floor or over the boots.';
}

const AS_WORN_CHECK = ' Nothing is shortened, lengthened or moved to show or hide another garment; a garment hidden as it would be when worn is fine.';

/** Last line of the try-on prompt, also used for providers that take one flat prompt. */
export function tryonFinalCheck(
  version: string,
  hasReference = true,
  extras: { wear?: boolean; history?: boolean } = {},
): string {
  // tryon-v2.3 (Dec 22): when the person chose how items are worn, the last line checks that too.
  // tryon-v2.4 (Dec 23): and that the notes from earlier attempts are followed.
  const wear =
    (extras.wear || version === 'tryon-v2.3' ? ' Each garment sits exactly as described under "How it is worn", all the way around.' : '') +
    (extras.history ? ' The person\'s notes on earlier attempts are followed, the newest winning.' : '');
  if (!hasReference) return 'Final check: the complete outfit is worn on a pale skin-toned retail mannequin, not a living person, exactly as it would be worn in real life.' + AS_WORN_CHECK + wear;
  return version === 'tryon-v2' || version === 'tryon-v1'
    ? 'Final check: the face must match the reference photos.' + AS_WORN_CHECK
    : 'Final check: the face must match the reference photos and face the camera.' + AS_WORN_CHECK + wear;
}

/**
 * Dec 22: the person's choices for how each item is worn. They change only how the listed garments sit.
 * tryon-v2.3: each line describes the whole garment's physical state (lib/wear.ts), and one rule says
 * a garment is in one state only. Image models lean to catalog habits such as a front-only tuck or one
 * rolled sleeve, so a bare label ("untucked") was not enough.
 */
export function wearBlock(wear?: string | null): string {
  const w = wear?.trim();
  return w
    ? '\nHow it is worn (follow exactly; do not add, remove or change any garment):\n' +
        w +
        '\nEach line describes the whole garment. Apply it all the way around, front, sides and back, and on both arms or legs. Never mix two states on one garment, such as a partly tucked hem, one sleeve rolled or a half-buttoned front.'
    : '';
}

export function buildTryonPartsByVersion(version: string, input: TryonPromptInput): {
  version: string;
  parts: TryonRequestPart[];
} {
  // Dec 31: a trouser's own length goes in the "How it is worn" block, which every model reads.
  const lengthLines = input.garments.map((g) => { const l = garmentLengthLine(g); return l ? `${g.name}: ${l}` : ''; }).filter(Boolean);
  if (lengthLines.length) input = { ...input, wearDirection: [input.wearDirection?.trim(), ...lengthLines].filter(Boolean).join('\n') };
  const hasReference = input.refImages.length > 0;
  const mannequinInstruction = 'Generate a realistic full-body fashion product photograph of a pale skin-toned retail display mannequin with a smooth, minimal-feature face. Stand it upright facing the camera, fully dressed in the listed garments, head to toe, against a clean warm neutral studio wall. This is a mannequin, not a human model. Use garment photos only for the clothing, never for a face or body.';
  if (version === 'tryon-v1') {
    const garmentImgs = input.garments.map((g) => g.image).filter((x): x is TryonInlineImage => Boolean(x));
    return {
      version: 'tryon-v1',
      parts: [
        {
          text:
            (hasReference
              ? 'Generate a natural, realistic full-body editorial photograph of the exact person shown in the supplied reference photos wearing all of the following garments accurately in natural daylight against a clean warm neutral studio wall:\n'
              : mannequinInstruction + '\n') +
            TRYON_AS_WORN_RULE + '\n' +
            input.pieceDesc +
            (input.layerNote ?? '') +
            (input.stylingDirection ? '\nStyling direction (do not change the listed pieces): ' + input.stylingDirection : '') +
            wearBlock(input.wearDirection) +
            (input.history ?? '') +
            (input.fixInstruction ?? '') + (hasReference ? '' : '\n' + tryonFinalCheck(version, false, { wear: !!input.wearDirection?.trim(), history: !!input.history?.trim() })),
        },
        ...input.refImages,
        ...garmentImgs,
        ...(hasReference && input.prevImage ? [input.prevImage] : []),
      ],
    };
  }

  const refCount = input.refImages.length;
  // tryon-v2.1 (Dec 21): GPT Image turned the face sideways, so the face could not be judged.
  const poseLines = version === 'tryon-v2' ? [] : [TRYON_POSE_INSTRUCTION];
  const parts: TryonRequestPart[] = [
    {
      text: [
        ...(hasReference ? [
          'Identity is the top priority. The person must be the same individual as in the reference photos: same face shape, eyes, nose, mouth, skin tone, hair colour and style, age and body proportions.',
          'Never take a face or body from a garment photo or invent a new one.',
          'If garments and identity conflict, keep the identity and adjust how the garment sits.',
          ...poseLines,
          'Generate a natural, realistic full-body editorial photograph of this exact person wearing all of the following garments accurately in natural daylight against a clean warm neutral studio wall:',
        ] : [mannequinInstruction]),
        'Frame as a vertical 3:4 portrait full-body photograph with the subject filling most of the frame height.',
        'Copy small construction details exactly where they show: perforations and brogue lines on shoes, embroidery, buttons, collars.',
        TRYON_AS_WORN_RULE,
        input.pieceDesc +
          (input.layerNote ?? '') +
          (input.stylingDirection ? '\nStyling direction (do not change the listed pieces): ' + input.stylingDirection : '') +
          wearBlock(input.wearDirection) +
            (input.history ?? '') +
          (input.fixInstruction ?? ''),
      ].join('\n'),
    },
  ];

  input.refImages.forEach((img, idx) => {
    parts.push({
      text: `REFERENCE PHOTO ${idx + 1} of ${refCount}: the person to dress. Use this face and body.`,
    });
    parts.push(img);
  });

  for (const g of input.garments) {
    if (!g.image) continue;
    const label = [g.category, g.brandName, g.name].filter(Boolean).join(' ').trim();
    parts.push({
      text: `GARMENT PHOTO: ${label}. Use ONLY the clothing. Ignore any person, face, mannequin or background in this photo.`,
    });
    parts.push(g.image);
  }

  if (hasReference && input.prevImage) {
    parts.push({
      text: 'PREVIOUS ATTEMPT: keep what is right; the fix notes say what to change. Identity still comes from the reference photos.',
    });
    parts.push(input.prevImage);
  }

  const hasWear = !!input.wearDirection?.trim();
  const hasHistory = !!input.history?.trim();
  const outVersion = version === 'tryon-v2' ? 'tryon-v2' : hasHistory ? 'tryon-v2.4' : hasWear ? 'tryon-v2.3' : 'tryon-v2.1';
  parts.push({
    text: tryonFinalCheck(outVersion, hasReference, { wear: hasWear, history: hasHistory }),
  });

  return {
    // tryon-v2.2 (Dec 22): v2.1 plus "How it's worn" lines when the person chose any.
    // tryon-v2.3 (Dec 22): those lines describe the whole garment's state, with a one-state rule and a final check.
    // tryon-v2.4 (Dec 23): plus the person's notes from the last 3 noted attempts on the outfit.
    version: outVersion,
    parts,
  };
}

/** Every generation, including a fix, plans the complete outfit image set. */
export function tryonLayerSpecs<T extends {role:string}>(edges:T[]){
  const base=edges.filter(e=>e.role==='base');
  const warm=edges.filter(e=>e.role==='warm');
  return [
    {layerLabel:'Base' as const,sortOrder:0 as const,layerEdges:base.length?base:edges},
    ...(warm.length?[{layerLabel:'Warm' as const,sortOrder:1 as const,layerEdges:[...warm,...base]}]:[]),
  ];
}
