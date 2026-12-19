'use client';

import { useRef, useState } from 'react';
import {
  categoryGlyph,
  mediaUrl,
  primaryMediaId,
  scenarioGlyph,
  shortPieceLabel,
} from './format';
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

/**
 * Shared single-source-of-truth OutfitCard component used in Outfits,
 * Wardrobe Piece Detail, and Watchlist Item Detail.
 * Media order: valid AI try-ons first, warm-integrated flat-lay collage last.
 */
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
}: OutfitCardProps) {
  const [slide, setSlide] = useState(0);
  const [showInsulation, setShowInsulation] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(outfit.rejectReason || '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const primaryEdges = outfit.items.filter((e) => e.role !== 'insulation');
  const insulationEdges = outfit.items.filter((e) => e.role === 'insulation');

  const collagePieces = primaryEdges
    .map((e) => ({ edge: e, item: itemById.get(e.itemId) }))
    .filter((x): x is { edge: OutfitRecord['items'][number]; item: ItemRecord } => Boolean(x.item))
    .sort((a, b) => (COLLAGE_RANK[a.item.category] ?? 9) - (COLLAGE_RANK[b.item.category] ?? 9));

  const insulationPieces = insulationEdges
    .map((e) => itemById.get(e.itemId))
    .filter((i): i is ItemRecord => Boolean(i));

  const tryonSlides = outfit.media;
  const totalSlides = tryonSlides.length + 1; // try-ons first, collage last

  const shortSummary = collagePieces
    .slice(0, 4)
    .map((p) => shortPieceLabel(p.item))
    .join(' · ');

  const isAi = /^ai|gemini|claude|agent/i.test(outfit.lastUpdatedBy || '');

  async function runAction(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed. Please retry.');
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

  const canEditComposition = !outfit.isLocked && !outfit.isTentative && !outfit.isRetired && Boolean(onEdit);

  return (
    <article
      className={`overflow-hidden rounded-3xl border transition-colors ${
        outfit.isRejected
          ? 'border-red-300/60 bg-white/70 opacity-85 dark:border-red-900/50 dark:bg-[#18181B]/70'
          : outfit.isLocked
            ? 'border-[#1D1D1F]/30 bg-white shadow-sm dark:border-white/25 dark:bg-[#18181B]'
            : 'border-[#E8E6E1] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-[#27272A] dark:bg-[#18181B]'
      }`}
    >
      {/* Swipeable Media Carousel: AI try-ons first -> warm-integrated collage last */}
      <div className="relative bg-[#F3F0EB] dark:bg-[#1E1E22]">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex snap-x snap-mandatory overflow-x-auto no-scrollbar"
        >
          {tryonSlides.map((m) => (
            <div
              key={m.id}
              className="relative aspect-[4/5] w-full shrink-0 snap-center overflow-hidden bg-[#F3F0EB] dark:bg-[#1E1E22]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl(m.id)}
                alt={`Outfit #${outfit.outfitNumber} AI try-on`}
                loading="lazy"
                className="h-full w-full object-cover object-top"
              />
              <span className="absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                ✨ AI Try-On
              </span>
            </div>
          ))}

          {/* Flat-lay warm-integrated studio collage (always last slide) */}
          <div
            className={`relative aspect-[4/5] w-full shrink-0 snap-center bg-[#F3F0EB] p-3 dark:bg-[#1E1E22] ${
              totalSlides > 1 ? 'pb-9' : ''
            }`}
          >
            <div
              className={`grid h-full w-full gap-2 ${
                collagePieces.length <= 2
                  ? 'grid-cols-2 grid-rows-1'
                  : collagePieces.length <= 4
                    ? 'grid-cols-2 grid-rows-2'
                    : 'grid-cols-3 grid-rows-2'
              }`}
            >
              {collagePieces.slice(0, 6).map(({ edge, item }) => {
                const thumbId = primaryMediaId(item.media);
                return (
                  <button
                    key={`${edge.role}:${item.id}`}
                    type="button"
                    onClick={() => onSelectItem?.(item)}
                    className="group relative flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-white/85 p-1.5 text-left transition active:scale-[0.98] dark:bg-[#26262B]/90"
                  >
                    {thumbId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mediaUrl(thumbId)}
                        alt={shortPieceLabel(item)}
                        loading="lazy"
                        className="h-full w-full rounded-xl object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-1 p-2 text-center">
                        <span className="text-2xl">{categoryGlyph(item.category)}</span>
                        <span className="line-clamp-2 text-[11px] font-medium opacity-75">
                          {shortPieceLabel(item)}
                        </span>
                      </div>
                    )}
                    <span className="absolute bottom-1.5 left-1.5 max-w-[90%] truncate rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-[#1D1D1F] shadow-xs dark:bg-black/75 dark:text-[#F5F5F7]">
                      {edge.role === 'warm' ? '🧥 ' : ''}
                      {item.stage === 'watchlist' ? '🛍️ ' : ''}
                      {shortPieceLabel(item)}
                    </span>
                  </button>
                );
              })}
            </div>
            {collagePieces.length === 0 && (
              <div className="flex h-full items-center justify-center text-xs opacity-60">
                No pieces linked
              </div>
            )}
          </div>
        </div>

        {/* Status pills top-right */}
        <div className="pointer-events-none absolute right-3 top-3 flex flex-wrap justify-end gap-1.5">
          {outfit.isLocked && (
            <span className="rounded-full bg-[#1D1D1F]/85 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs dark:bg-white/90 dark:text-[#111113]">
              🔒 Locked
            </span>
          )}
          {outfit.isTentative && (
            <span className="rounded-full bg-amber-600/90 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
              Watchlist Look
            </span>
          )}
          {outfit.isRejected && (
            <span className="rounded-full bg-red-600/90 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
              Rejected
            </span>
          )}
          {outfit.isBroken && !outfit.isRejected && (
            <span className="rounded-full bg-zinc-700/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
              Needs Piece
            </span>
          )}
        </div>

        {/* Carousel dot indicators */}
        {totalSlides > 1 && (
          <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 backdrop-blur-xs">
            {Array.from({ length: totalSlides }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => jumpToSlide(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === slide ? 'w-4 bg-white' : 'w-1.5 bg-white/50'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="space-y-2.5 px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                #{outfit.outfitNumber}
              </span>
              <span>·</span>
              <span className="truncate">
                {scenarioGlyph(scenario)} {scenario?.name ?? 'Occasion'}
              </span>
              <span>·</span>
              <span>{isAi ? '✨ AI' : 'Manual'}</span>
            </div>
            <h3 className="mt-0.5 truncate text-[15px] font-semibold leading-snug text-[#1D1D1F] dark:text-[#F5F5F7]">
              {outfit.name || shortSummary || `Look #${outfit.outfitNumber}`}
            </h3>
            {outfit.name && shortSummary && (
              <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
                {shortSummary}
              </p>
            )}
          </div>
        </div>

        {/* Collapsible Optional Insulation Layer */}
        {insulationPieces.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowInsulation((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F0EB] px-2.5 py-1 text-[11px] font-medium text-[#1D1D1F] dark:bg-[#27272A] dark:text-[#E4E4E7]"
            >
              <span>❄️ + Insulation ({insulationPieces.length})</span>
              <span>{showInsulation ? '▴' : '▾'}</span>
            </button>
            {showInsulation && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {insulationPieces.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => onSelectItem?.(it)}
                    className="rounded-lg border border-[#E8E6E1] px-2 py-1 text-xs dark:border-[#3F3F46]"
                  >
                    {shortPieceLabel(it)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Existing Rejection Tags or Contextual Note */}
        {(outfit.rejectionReasons.length > 0 || (outfit.rejectReason && !editingNote)) && (
          <div className="rounded-xl bg-[#F7F6F2] px-3 py-2 text-xs text-[#48484A] dark:bg-[#232327] dark:text-[#D4D4D8]">
            {outfit.rejectionReasons.length > 0 && (
              <div className="mb-1 flex flex-wrap gap-1">
                {outfit.rejectionReasons.map((r) => (
                  <span
                    key={r}
                    className="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300"
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}
            {outfit.rejectReason && <p className="leading-relaxed">{outfit.rejectReason}</p>}
          </div>
        )}

        {/* Inline Note Editor */}
        {editingNote && (
          <div className="space-y-2 rounded-2xl border border-[#E8E6E1] p-2.5 dark:border-[#3F3F46]">
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={2}
              placeholder="Add a styling note (preserved when locked or unlocked)..."
              className="w-full resize-none bg-transparent text-xs outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setNoteDraft(outfit.rejectReason || '');
                  setEditingNote(false);
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium opacity-70"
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
                className="rounded-lg bg-[#1D1D1F] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[#111113]"
              >
                {busy === 'note' ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        {/* Consistent Icon-First Action Bar (44px tap targets) */}
        <div className="flex items-center justify-between border-t border-[#F0EEE9] pt-2 dark:border-[#27272A]">
          <div className="flex items-center gap-1">
            {onGenerateTryon && !outfit.isRejected && (
              <button
                type="button"
                title="Generate AI Try-On"
                disabled={busy !== null}
                onClick={() => runAction('tryon', () => onGenerateTryon(outfit))}
                className="flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium text-[#1D1D1F] transition hover:bg-[#F3F0EB] active:scale-95 disabled:opacity-40 dark:text-[#F5F5F7] dark:hover:bg-[#27272A]"
              >
                <span>{busy === 'tryon' ? '⏳' : '✨'}</span>
                <span className="hidden sm:inline">Try-On</span>
              </button>
            )}
            <button
              type="button"
              title="Note"
              disabled={busy !== null}
              onClick={() => {
                setNoteDraft(outfit.rejectReason || '');
                setEditingNote((v) => !v);
              }}
              className={`flex h-11 w-11 items-center justify-center rounded-xl text-base transition active:scale-95 ${
                outfit.rejectReason
                  ? 'bg-[#F3F0EB] text-[#1D1D1F] dark:bg-[#27272A] dark:text-white'
                  : 'opacity-70 hover:bg-[#F3F0EB] dark:hover:bg-[#27272A]'
              }`}
            >
              💬
            </button>
            {onEdit && (
              <button
                type="button"
                title={
                  outfit.isLocked
                    ? 'Unlock to edit pieces'
                    : outfit.isTentative
                      ? 'Watchlist looks cannot edit composition'
                      : 'Edit pieces'
                }
                disabled={!canEditComposition || busy !== null}
                onClick={() => canEditComposition && onEdit(outfit)}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-base opacity-75 transition hover:bg-[#F3F0EB] active:scale-95 disabled:opacity-25 dark:hover:bg-[#27272A]"
              >
                ✏️
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {outfit.isRejected ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction('undo', () => onUndoReject(outfit))}
                className="flex h-11 items-center justify-center rounded-xl border border-[#E8E6E1] px-3.5 text-xs font-semibold transition active:scale-95 disabled:opacity-40 dark:border-[#3F3F46]"
              >
                {busy === 'undo' ? '...' : 'Undo Reject'}
              </button>
            ) : (
              <button
                type="button"
                title="Reject outfit"
                disabled={busy !== null}
                onClick={() => onOpenReject(outfit)}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-base opacity-75 transition hover:bg-red-50 hover:opacity-100 active:scale-95 disabled:opacity-40 dark:hover:bg-red-950/30"
              >
                👎
              </button>
            )}

            <button
              type="button"
              title={outfit.isLocked ? 'Unlock outfit' : 'Lock outfit'}
              disabled={busy !== null}
              onClick={() => runAction('lock', () => onToggleLock(outfit))}
              className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-3 text-xs font-semibold transition active:scale-95 disabled:opacity-40 ${
                outfit.isLocked
                  ? 'bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#111113]'
                  : 'border border-[#E8E6E1] bg-transparent text-[#1D1D1F] hover:bg-[#F3F0EB] dark:border-[#3F3F46] dark:text-[#F5F5F7] dark:hover:bg-[#27272A]'
              }`}
            >
              <span>{busy === 'lock' ? '⏳' : outfit.isLocked ? '🔒' : '🔓'}</span>
              <span>{outfit.isLocked ? 'Locked' : 'Lock'}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
