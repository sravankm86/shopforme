'use client';

import { useRef, useState } from 'react';
import { mediaUrl, primaryMediaId, shortPieceLabel } from './format';
import {
  LockIcon,
  MessageIcon,
  PencilIcon,
  ScenarioIcon,
  SnowflakeIcon,
  SparklesIcon,
  SunIcon,
  ThumbsDownIcon,
  UndoIcon,
  UnlockIcon,
} from './Icons';
import type { ItemRecord, OutfitRecord, ScenarioRecord } from './types';

export interface OutfitCardProps {
  outfit: OutfitRecord;
  scenario?: ScenarioRecord | null;
  itemById: Map<string, ItemRecord>;
  onToggleLock: (outfit: OutfitRecord) => Promise<void>;
  onOpenReject: (outfit: OutfitRecord) => void;
  onUndoReject: (outfit: OutfitRecord) => Promise<void>;
  onSaveNote: (outfit: OutfitRecord, note: string) => Promise<void>;
  onEdit?: (outfit: OutfitRecord) => void;
  onGenerateTryon?: (outfit: OutfitRecord) => Promise<void>;
  onSelectItem?: (item: ItemRecord) => void;
  compact?: boolean;
  onOpen?: () => void;
  reviewingAccuracy?: boolean;
}

const COLLAGE_RANK: Record<string, number> = {
  'One-pieces': 1,
  Sets: 1,
  Shirts: 2,
  Sweaters: 3,
  Outerwear: 4,
  Pants: 5,
  Shorts: 5,
  Shoes: 6,
  Accessories: 7,
};

export function OutfitCard({
  outfit,
  scenario,
  itemById,
  onToggleLock,
  onOpenReject,
  onUndoReject,
  onSaveNote,
  onEdit,
  onGenerateTryon,
  onSelectItem,
  compact = false,
  onOpen,
  reviewingAccuracy = false,
}: OutfitCardProps) {
  const [slide, setSlide] = useState(0);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(outfit.rejectReason || '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const collagePieces = outfit.items
    .map((e) => ({ edge: e, item: itemById.get(e.itemId) }))
    .filter((x): x is { edge: OutfitRecord['items'][number]; item: ItemRecord } => Boolean(x.item))
    .sort((a, b) => (COLLAGE_RANK[a.item.category] ?? 9) - (COLLAGE_RANK[b.item.category] ?? 9));
  // A set or one-piece outfit is a single composition, not half of a two-column grid.
  const singlePieceCollage = outfit.items.length === 1 && collagePieces.length === 1;

  const tryonSlides = outfit.media.filter(m=>!m.isGenerated || m.id===outfit.verifiedTryonId);
  const historicalSlides = outfit.media.filter(m=>m.isGenerated && m.id!==outfit.verifiedTryonId);
  const regenerating = ['queued','running','delayed'].includes(outfit.tryonTaskStatus??'');
  const totalSlides = tryonSlides.length + historicalSlides.length + 1;
  const showingCollage = slide === tryonSlides.length;

  const shortSummary = collagePieces
    .map((p) => shortPieceLabel(p.item) || p.item.category)
    .join(' · ');

  const baseModes = new Set(
    collagePieces
      .filter((p) => p.edge.role === 'base' && (p.item.weatherMode === 'Hot' || p.item.weatherMode === 'Cold'))
      .map((p) => p.item.weatherMode),
  );
  const weatherKind: 'Hot' | 'Cold' | null =
    baseModes.size === 1 ? ([...baseModes][0] as 'Hot' | 'Cold') : null;

  async function runAction(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(null);
    }
  }

  function handleScroll() {
    const el = scrollerRef.current;
    if (!el || !el.clientWidth) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== slide) setSlide(Math.max(0, Math.min(totalSlides - 1, idx)));
  }

  function jumpToSlide(idx: number) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
    setSlide(idx);
  }

  const canEditComposition =
    !outfit.isLocked && !outfit.isTentative && !outfit.isRetired && Boolean(onEdit);

  return (
    <article className="ui-outfit-card space-y-2.5">
      {/* Borderless Photo-First Media Carousel */}
      <div className={`relative overflow-hidden rounded-2xl bg-[var(--surface)] ${singlePieceCollage ? 'single-piece-media' : ''}`}>
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
        >
          {tryonSlides.map((m) => (
            <div
              key={m.id}
              className="look-photo relative w-full shrink-0 snap-center overflow-hidden bg-[var(--surface)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl(m.id)}
                alt={`${m.isGenerated ? "AI try-on" : "Photo"} of outfit #${outfit.outfitNumber}`}
                loading="lazy"
                className="h-full w-full object-contain"
              />
              <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                {m.isGenerated ? "AI try-on" : "Photo"}
              </span>
            </div>
          ))}

          {/* Current linked pieces */}
          <div
            className={`look-photo relative w-full shrink-0 snap-center bg-[var(--collage)] p-2 ${
              totalSlides > 1 ? 'pb-8' : ''
            }`}
          >
            <div
              className="grid h-full w-full gap-1.5"
              style={{gridTemplateColumns: `repeat(${singlePieceCollage ? 1 : collagePieces.length > 4 ? 3 : 2}, minmax(0,1fr))`, gridTemplateRows: `repeat(${Math.max(1,Math.ceil(collagePieces.length/(collagePieces.length>4?3:2)))}, minmax(0,1fr))`}}
            >
              {collagePieces.map(({ edge, item }) => {
                const thumbId = primaryMediaId(item.media);
                return (
                  <button
                    key={`${edge.role}:${item.id}`}
                    type="button"
                    onClick={() => onSelectItem?.(item)}
                    className={`relative min-h-0 min-w-0 flex flex-col items-center justify-center overflow-hidden rounded-xl text-center transition active:scale-[0.98] ${singlePieceCollage ? 'collage-single-tile' : 'bg-[var(--collage-tile)] p-2'}`}
                  >
                    {thumbId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mediaUrl(thumbId)}
                        alt={shortPieceLabel(item)}
                        loading="lazy"
                        className={singlePieceCollage ? 'collage-single-image' : 'h-full w-full object-contain'}
                      />
                    ) : (
                      <span className="line-clamp-2 text-[11px] font-medium text-[var(--collage-ink)]">
                        {shortPieceLabel(item)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {collagePieces.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center text-[12px] text-[var(--collage-ink)]">
                No pieces
              </div>
            )}
          </div>
          {historicalSlides.map(m=><div key={m.id} className="look-photo relative w-full shrink-0 snap-center overflow-hidden bg-[var(--surface)]">
            <img src={mediaUrl(m.id)} alt="Historical AI try-on" loading="lazy" className="h-full w-full object-contain"/>
            <span className="absolute left-3 top-3 rounded-full bg-black/75 px-2.5 py-1 text-[10px] font-semibold text-white">{m.id===outfit.staleTryonId?'Outdated AI image':'Unverified AI image'}</span>
          </div>)}
        </div>

        {regenerating && <div role="status" className="pointer-events-none absolute bottom-9 left-2 right-2 rounded-xl bg-black/75 px-3 py-2 text-xs font-semibold text-white flex items-center gap-2">{outfit.tryonTaskStatus!=='delayed'&&<span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent"/>}{outfit.tryonTaskStatus==='delayed'?'Try-on delayed · check Activity':outfit.tryonTaskStatus==='queued'?'Try-on regeneration queued':'Regenerating AI try-on…'}</div>}
        {/* Floating status badge */}
        {(outfit.isLocked || outfit.isTentative || outfit.isRejected || outfit.isBroken) && (
          <div className="pointer-events-none absolute right-3 top-3 flex gap-1.5">
            {outfit.isLocked && (
              <span
                aria-label="Locked"
                title="Locked"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--positive)] text-white shadow-sm"
              >
                <LockIcon size={14} />
              </span>
            )}
            {outfit.isTentative && (
              <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                Watchlist
              </span>
            )}
            {outfit.isRejected && (
              <span className="rounded-full bg-[var(--caution)] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                Rejected
              </span>
            )}
            {outfit.isBroken && !outfit.isRejected && (
              <span className="rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                Incomplete
              </span>
            )}
          </div>
        )}

        {/* Carousel dots */}
        {totalSlides > 1 && (
          <div className={`absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-2.5 py-1 ${showingCollage ? 'bg-[var(--collage)]' : 'bg-black/35 backdrop-blur-sm'}`}>
            {Array.from({ length: totalSlides }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => jumpToSlide(idx)}
                aria-current={idx === slide ? 'true' : undefined}
                className={`h-1.5 rounded-full transition-all ${idx === slide ? 'w-4' : 'w-1.5'} ${
                  showingCollage
                    ? (idx === slide ? 'bg-[var(--collage-ink)]' : 'bg-[var(--collage-dot)]')
                    : (idx === slide ? 'bg-white' : 'bg-white/50')
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Minimal Typography & Action Row */}
      <div className="space-y-2 px-0.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <h3 title={shortSummary} className="text-sm font-semibold leading-snug tracking-[-0.01em]">
              {shortSummary || `Outfit #${outfit.outfitNumber}`}
            </h3>
            {reviewingAccuracy && outfit.name && outfit.name!==shortSummary && <details className="text-[11px] text-[var(--muted)]"><summary className="cursor-pointer">Original saved title</summary><p>{outfit.name}</p></details>}
            {collagePieces.length!==outfit.items.length && <p className="text-xs text-[var(--caution)]">Some linked pieces are unavailable.</p>}
            {!regenerating && outfit.tryonTaskStatus==="failed" && <p role="status" className="text-xs text-[var(--caution)]">Try-on failed · retry in Activity.</p>}
            {historicalSlides.length>0 && <p className="text-[11px] text-[var(--muted)]">{historicalSlides.some(m=>m.id===outfit.staleTryonId)?'Outdated AI image':'Historical AI image not verified against linked pieces'}</p>}
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted)]">
              <span className="tabular-nums font-medium">#{outfit.outfitNumber}</span>
              {scenario && (
                <span
                  title={`Occasion: ${scenario.name}`}
                  aria-label={`Occasion: ${scenario.name}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--fg)]"
                >
                  <ScenarioIcon name={scenario.name} slug={scenario.slug} size={13} />
                </span>
              )}
              {scenario && <span>{scenario.name}</span>}
              {weatherKind && (
                <span
                  title={`Weather: ${weatherKind}`}
                  aria-label={`Weather: ${weatherKind}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--fg)]"
                >
                  {weatherKind === 'Hot' ? <SunIcon size={13} /> : <SnowflakeIcon size={13} />}
                </span>
              )}
              {weatherKind && <span>{weatherKind}</span>}
              {outfit.tryonGeneratedBy && tryonSlides.some(m=>m.isGenerated) && <span className="inline-flex items-center gap-1"><SparklesIcon size={12}/>{outfit.tryonGeneratedBy}</span>}
            </div>
          </div>
        </div>

        {compact ? <button type="button" className="ui-button w-full" onClick={onOpen}>View outfit</button> : <>
        {/* Tags / Note */}
        {(outfit.rejectionReasons.length > 0 || (outfit.rejectReason && !editingNote)) && (
          <div className="space-y-1 rounded-xl bg-[var(--surface)] px-3 py-2 text-[12px]">
            {outfit.rejectionReasons.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {outfit.rejectionReasons.map((r) => (
                  <span
                    key={r}
                    className="rounded-full bg-[var(--caution-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--caution)]"
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}
            {outfit.rejectReason && (
              <p className="text-[var(--muted)]">{outfit.rejectReason}</p>
            )}
          </div>
        )}

        {/* Inline note editor */}
        {editingNote && (
          <div className="space-y-2 rounded-2xl border border-[var(--line-strong)] p-2.5">
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={2}
              placeholder="Note"
              className="w-full resize-none bg-transparent text-[13px] outline-none"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNoteDraft(outfit.rejectReason || '');
                  setEditingNote(false);
                }}
                className="rounded-full px-3 py-1 text-[12px] font-semibold text-[var(--muted)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  runAction('note', async () => {
                    await onSaveNote(outfit, noteDraft.trim());
                    setEditingNote(false);
                  })
                }
                className="rounded-full bg-[var(--ink)] px-3.5 py-1 text-[12px] font-semibold text-[var(--bg)] disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="text-[12px] font-medium text-[var(--caution)]">{error}</p>
        )}

        {/* Clean Icon Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-0.5">
            {onGenerateTryon && !outfit.isRejected && !outfit.isRetired && (
              <button
                type="button"
                aria-label="Generate AI try-on"
                title={regenerating?"Try-on regeneration in progress":"Generate AI try-on"}
                disabled={busy !== null || regenerating}
                onClick={() => {
                  if (window.confirm(`Generate AI try-on image for #${outfit.outfitNumber}?`)) {
                    runAction('tryon', () => onGenerateTryon(outfit));
                  }
                }}
                className="outfit-action flex h-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-40"
              >
                <SparklesIcon size={17} /><span className="outfit-action-label">Try-on</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Note"
              title={outfit.isLocked ? 'Unlock to edit note' : 'Note'}
              disabled={busy !== null || outfit.isLocked || outfit.isRetired}
              onClick={() => {
                setNoteDraft(outfit.rejectReason || '');
                setEditingNote((v) => !v);
              }}
              className={`outfit-action flex h-10 items-center justify-center rounded-full transition hover:bg-[var(--surface)] disabled:opacity-25 ${
                outfit.rejectReason ? 'text-[var(--fg)]' : 'text-[var(--muted)]'
              }`}
            >
              <MessageIcon size={17} /><span className="outfit-action-label">Note</span>
            </button>
            {onEdit && (
              <button
                type="button"
                aria-label="Edit"
                title={outfit.isLocked ? 'Unlock to edit' : 'Edit'}
                disabled={!canEditComposition || busy !== null}
                onClick={() => canEditComposition && onEdit(outfit)}
                className="outfit-action flex h-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-25"
              >
                <PencilIcon size={16} /><span className="outfit-action-label">Edit</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {outfit.isRejected ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction('undo', () => onUndoReject(outfit))}
                className="flex h-9 items-center gap-1 rounded-full border border-[var(--line-strong)] px-3 text-[12px] font-semibold disabled:opacity-40"
              >
                <UndoIcon size={14} />
                <span>Undo</span>
              </button>
            ) : (
              <button
                type="button"
                aria-label="Reject"
                title={outfit.isLocked ? 'Unlock to reject' : 'Reject'}
                disabled={busy !== null || outfit.isLocked || outfit.isRetired}
                onClick={() => onOpenReject(outfit)}
                className="outfit-action flex h-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--caution-soft)] hover:text-[var(--caution)] disabled:opacity-25"
              >
                <ThumbsDownIcon size={17} /><span className="outfit-action-label">Reject</span>
              </button>
            )}

            <button
              type="button"
              aria-label={outfit.isLocked ? 'Unlock' : 'Lock'}
              disabled={busy !== null || outfit.isRetired}
              onClick={() => runAction('lock', () => onToggleLock(outfit))}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition active:scale-95 disabled:opacity-40 ${
                outfit.isLocked
                  ? 'bg-[var(--positive)] text-white'
                  : 'border border-[var(--line-strong)] text-[var(--fg)] hover:bg-[var(--surface)]'
              }`}
            >
              {outfit.isLocked ? <LockIcon size={14} /> : <UnlockIcon size={14} />}
              <span>{outfit.isLocked ? 'Locked' : 'Lock'}</span>
            </button>
          </div>
        </div>
        </>}
      </div>
    </article>
  );
}

