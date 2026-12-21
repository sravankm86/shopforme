'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CardActionBar, CardIconAction, CardPrimaryAction } from './CardActions';
import { SheetShell } from './Sheets';
import { outfitCardPermissions } from './ui-model';
import { mediaUrl, primaryMediaId, shortPieceLabel } from './format';
import {
  LockIcon,
  ChevronRightIcon,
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

const seenOutfits = new Set<string>();
const seenTryons = new Set<string>();

export interface TryonFixOptions {
  fixNote?: string;
  fixTags?: string[];
  parentMediaAssetId?: string;
}

export interface OutfitCardProps {
  outfit: OutfitRecord;
  scenario?: ScenarioRecord | null;
  itemById: Map<string, ItemRecord>;
  onToggleLock: (outfit: OutfitRecord) => Promise<void>;
  onOpenReject: (outfit: OutfitRecord) => void;
  onUndoReject: (outfit: OutfitRecord) => Promise<void>;
  onSaveNote: (outfit: OutfitRecord, note: string) => Promise<void>;
  onEdit?: (outfit: OutfitRecord) => void;
  onGenerateTryon?: (outfit: OutfitRecord, fix?: TryonFixOptions) => Promise<void>;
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
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = `${outfit.userId}:${outfit.id}`;
    if (!seenOutfits.has(key)) {
      seenOutfits.add(key);
      void fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'look',
          outfitId: outfit.id,
          userId: outfit.userId,
          event: 'seen',
          surface: outfit.isTentative ? 'watchlist_detail' : compact ? 'explore' : 'outfits_feed',
        }),
      }).catch(() => undefined);
    }
    if (outfit.media.length > 0 && !seenTryons.has(key)) {
      seenTryons.add(key);
      void fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'tryon_image',
          outfitId: outfit.id,
          userId: outfit.userId,
          event: 'seen',
          surface: outfit.isTentative ? 'watchlist_detail' : 'outfits_feed',
        }),
      }).catch(() => undefined);
    }
  }, [outfit.id, outfit.userId, outfit.isTentative, outfit.media.length, compact]);
  const [slide, setSlide] = useState(0);
  const [editingNote, setEditingNote] = useState(false);
  const [confirmTryon, setConfirmTryon] = useState(false);
  const [fixNote, setFixNote] = useState('');
  const [fixTags, setFixTags] = useState<string[]>([]);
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

  const hasWarmLayer = outfit.items.some((e) => e.role === 'warm');
  const userPhotos = outfit.media.filter((m) => !m.isGenerated);
  const generatedPhotos = outfit.media.filter((m) => m.isGenerated);
  const pickLatest = (list: typeof generatedPhotos) =>
    (outfit.verifiedTryonId ? list.find((m) => m.id === outfit.verifiedTryonId) : undefined) ??
    list.find((m) => m.isPrimary) ??
    list[0] ??
    null;
  const baseTryon = pickLatest(generatedPhotos.filter((m) => (m.sortOrder ?? 0) !== 1));
  const warmTryon = hasWarmLayer ? pickLatest(generatedPhotos.filter((m) => m.sortOrder === 1)) : null;
  const layerTryons = [baseTryon, warmTryon].filter((m): m is NonNullable<typeof m> => Boolean(m));
  const tryonSlides = [...userPhotos, ...layerTryons];
  const regenerating = ['queued', 'running', 'delayed'].includes(outfit.tryonTaskStatus ?? '');
  const totalSlides = tryonSlides.length + 1;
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
    if (busy !== null) return;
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

  const permissions=outfitCardPermissions(outfit);
  const canEditComposition=permissions.edit && Boolean(onEdit);
  const canNote=permissions.note;
  const openLabel = `Open outfit #${outfit.outfitNumber}`;
  const wrapMedia = (children: ReactNode) => onOpen ? <button type="button" className="card-media-open relative h-full w-full" aria-label={openLabel} onClick={onOpen}>{children}</button> : <div className="relative h-full w-full">{children}</div>;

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
              {wrapMedia(<>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl(m.id)}
                alt={`${m.isGenerated ? "AI try-on" : "Photo"} of outfit #${outfit.outfitNumber}`}
                loading="lazy"
                className="h-full w-full object-contain"
              />
              <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                {!m.isGenerated
                  ? 'Photo'
                  : m.id === outfit.staleTryonId
                    ? hasWarmLayer
                      ? `Outdated · ${m.sortOrder === 1 ? 'Warm' : 'Base'}`
                      : 'Outdated AI image'
                    : hasWarmLayer
                      ? `AI · ${m.sortOrder === 1 ? 'Warm' : 'Base'}`
                      : 'AI try-on'}
              </span></>)}
            </div>
          ))}

          {/* Current linked pieces */}
          <div
            className={`look-photo relative w-full shrink-0 snap-center bg-[var(--collage)] p-2 ${
              totalSlides > 1 ? 'pb-8' : ''
            }`}
          >
            {wrapMedia(<>
            <div
              className="grid h-full w-full gap-1.5"
              style={{gridTemplateColumns: `repeat(${singlePieceCollage ? 1 : collagePieces.length > 4 ? 3 : 2}, minmax(0,1fr))`, gridTemplateRows: `repeat(${Math.max(1,Math.ceil(collagePieces.length/(collagePieces.length>4?3:2)))}, minmax(0,1fr))`}}
            >
              {collagePieces.map(({ edge, item }) => {
                const thumbId = primaryMediaId(item.media);
                const Tile = onOpen || !onSelectItem ? 'div' : 'button';
                return (
                  <Tile
                    key={`${edge.role}:${item.id}`}
                    {...(Tile==='button' ? {type:'button' as const, onClick:()=>onSelectItem?.(item), 'aria-label':`Open ${shortPieceLabel(item)}`} : {})}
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
                  </Tile>
                );
              })}
            </div>
            {collagePieces.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center text-[12px] text-[var(--collage-ink)]">
                No pieces
              </div>
            )}</>)}
          </div>
        </div>

        {regenerating && <div role="status" className="pointer-events-none absolute bottom-9 left-2 right-2 rounded-xl bg-black/75 px-3 py-2 text-xs font-semibold text-white flex items-center gap-2">{outfit.tryonTaskStatus!=='delayed'&&<span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent"/>}{outfit.tryonTaskStatus==='delayed'?'Try-on delayed · check Activity':outfit.tryonTaskStatus==='queued'?'Try-on regeneration queued':'Regenerating AI try-on…'}</div>}
        {/* Floating status badge */}
        {(outfit.isTentative || outfit.isRejected || outfit.isBroken) && (
          <div className="pointer-events-none absolute right-3 top-3 flex gap-1.5">
            {outfit.isTentative && (
              <span className="rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                Watchlist
              </span>
            )}
            {outfit.isRejected && (
              <span className="rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white">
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
              {onOpen ? <button type="button" className="card-title-open" onClick={onOpen} aria-label={openLabel}><span><span className="mr-1.5 whitespace-nowrap tabular-nums font-medium text-[var(--muted)]">#{outfit.outfitNumber}</span>{shortSummary || "Outfit"}</span><ChevronRightIcon size={17}/></button> : <><span className="mr-1.5 whitespace-nowrap tabular-nums font-medium text-[var(--muted)]">#{outfit.outfitNumber}</span>{shortSummary || "Outfit"}</>}
            </h3>
            {reviewingAccuracy && outfit.name && outfit.name!==shortSummary && <details className="text-[11px] text-[var(--muted)]"><summary className="cursor-pointer">Original saved title</summary><p>{outfit.name}</p></details>}
            {collagePieces.length!==outfit.items.length && <p className="text-xs text-[var(--caution)]">Some linked pieces are unavailable.</p>}
            {!regenerating && outfit.tryonTaskStatus==="failed" && <p role="status" className="text-xs text-[var(--caution)]">Try-on failed · retry in Activity.</p>}
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted)]">
              {compact && outfit.isLocked && <span className="inline-flex items-center gap-1"><LockIcon size={13}/>Locked</span>}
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

        {!compact && <>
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

        {editingNote && <SheetShell title={`Note · #${outfit.outfitNumber}`} onClose={()=>{ if (busy===null) setEditingNote(false); }} footer={
          <div className="space-y-2">{error && <p role="alert" className="text-xs text-[var(--caution)]">{error}</p>}
          <button type="button" className="ui-button ui-primary w-full" disabled={busy!==null || !canNote} onClick={()=>runAction('note',async()=>{await onSaveNote(outfit,noteDraft.trim());setEditingNote(false)})}>{busy==='note'?'Saving…':'Save note'}</button></div>
        }><textarea aria-label="Outfit note" value={noteDraft} onChange={e=>setNoteDraft(e.target.value)} rows={4} placeholder="Add a note" className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-base"/></SheetShell>}

        {confirmTryon && (() => {
          const isFix = tryonSlides.length > 0;
          const activeSlideAsset = tryonSlides[Math.min(slide, Math.max(0, tryonSlides.length - 1))] ?? tryonSlides[0];
          const TAGS = [
            'color wrong',
            'print or pattern wrong',
            'cut or fit wrong',
            'person changed',
            'item missing',
            'item added',
            'other',
          ];
          return (
            <SheetShell
              title={isFix ? `Fix try-on · #${outfit.outfitNumber}` : 'AI try-on'}
              onClose={() => { if (busy === null) setConfirmTryon(false); }}
              footer={
                <div className="space-y-2">
                  {error && <p role="alert" className="text-xs text-[var(--caution)]">{error}</p>}
                  <button
                    type="button"
                    className="ui-button ui-primary w-full"
                    disabled={busy !== null || regenerating || (isFix && !fixNote.trim() && fixTags.length === 0)}
                    onClick={() =>
                      runAction('tryon', async () => {
                        await onGenerateTryon?.(
                          outfit,
                          isFix
                            ? {
                                fixNote: fixNote.trim(),
                                fixTags,
                                parentMediaAssetId: activeSlideAsset?.id,
                              }
                            : undefined,
                        );
                        setFixNote('');
                        setFixTags([]);
                        setConfirmTryon(false);
                      })
                    }
                  >
                    {busy === 'tryon' ? 'Starting…' : isFix ? 'Fix image' : 'Generate try-on'}
                  </button>
                </div>
              }
            >
              {isFix ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {TAGS.map((tag) => {
                      const selected = fixTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setFixTags((prev) =>
                              prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                            )
                          }
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                            selected
                              ? 'bg-[var(--ink)] text-[var(--bg)]'
                              : 'border border-[var(--line-strong)] text-[var(--muted)]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    aria-label="What to fix"
                    value={fixNote}
                    onChange={(e) => setFixNote(e.target.value)}
                    rows={3}
                    placeholder="What should be fixed? (e.g. shirt should be darker navy, keep the same face)"
                    className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-sm outline-none focus:border-[var(--ink)]"
                  />
                </div>
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  Generate a new try-on image of outfit #{outfit.outfitNumber}?
                </p>
              )}
            </SheetShell>
          );
        })()}

        {error && !editingNote && !confirmTryon && (
          <p role="alert" className="text-[12px] font-medium text-[var(--caution)]">{error}</p>
        )}

        <CardActionBar change={<>
          {onGenerateTryon && permissions.tryon && <CardPrimaryAction
            label={regenerating ? 'Pending' : tryonSlides.length > 0 ? 'Fix' : 'Try on'}
            icon={<SparklesIcon size={17}/>}
            disabled={busy!==null||regenerating}
            onClick={()=>{setError(null);setFixNote('');setFixTags([]);setConfirmTryon(true)}}/>}
          {onEdit && <CardIconAction label="Edit outfit" title={outfit.isLocked?'Unlock to edit':outfit.isTentative?'Available after purchase':outfit.isRejected?'Undo rejection to edit':undefined}
            disabled={busy!==null||!canEditComposition} onClick={()=>onEdit(outfit)}><PencilIcon size={20}/></CardIconAction>}
        </>}>
          <CardIconAction label={outfit.isRejected?'Undo rejection':'Reject outfit'} title={outfit.isLocked?'Unlock to reject':undefined}
            disabled={busy!==null||!permissions.reject} pressed={outfit.isRejected || undefined}
            onClick={()=>outfit.isRejected?void runAction('undo',()=>onUndoReject(outfit)):onOpenReject(outfit)}>
            {outfit.isRejected?<UndoIcon size={20}/>:<ThumbsDownIcon size={20}/>}
          </CardIconAction>
          <CardIconAction label={outfit.isLocked?'Unlock outfit':'Lock outfit'} pressed={outfit.isLocked} disabled={busy!==null||!permissions.lock}
            onClick={()=>void runAction('lock',()=>onToggleLock(outfit))}>
            {outfit.isLocked?<LockIcon size={20}/>:<UnlockIcon size={20}/>}
          </CardIconAction>
          <CardIconAction label={outfit.rejectReason?'Edit comment':'Add comment'} title={outfit.isLocked?'Unlock to edit comment':undefined}
            disabled={busy!==null||!canNote} onClick={()=>{setError(null);setNoteDraft(outfit.rejectReason||'');setEditingNote(true)}}><MessageIcon size={20}/></CardIconAction>
        </CardActionBar>
        {!onOpen && onSelectItem && collagePieces.length>0 && <div className="space-y-2 border-t border-[var(--border)] pt-3">
          <h4 className="text-sm font-semibold">Pieces</h4>
          {collagePieces.map(({item,edge})=><button key={`${edge.role}:${item.id}`} type="button" className="explore-link" onClick={()=>onSelectItem(item)}>
            <span className="explore-thumb">{primaryMediaId(item.media)?<img src={mediaUrl(primaryMediaId(item.media)!)} alt="" loading="lazy"/>:<span>{item.category}</span>}</span><span className="min-w-0 flex-1"><strong>{shortPieceLabel(item)}</strong><p>{edge.role==='warm'?'Warm layer':item.category}</p></span><ChevronRightIcon size={18}/>
          </button>)}
        </div>}
        </>}
      </div>
    </article>
  );
}

