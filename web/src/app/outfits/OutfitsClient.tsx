'use client';

import { useState, useTransition } from 'react';
import { CloseIcon, LockIcon, UnlockIcon } from '@/components/Icons';
import { rejectOutfit, toggleOutfitLock } from '@/lib/actions';
import {
  REJECTION_REASONS,
  type OutfitCardDTO,
  type RejectionReason,
  type ScenarioDTO,
} from '@/lib/types';

interface Props {
  scenarios: ScenarioDTO[];
  outfits: OutfitCardDTO[];
}

export function OutfitsClient({ scenarios, outfits }: Props) {
  const [selectedScenario, setSelectedScenario] = useState<string>('all');
  const [showRejected, setShowRejected] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<OutfitCardDTO | null>(null);
  const [rejectText, setRejectText] = useState('');
  const [rejectTags, setRejectTags] = useState<RejectionReason[]>([]);
  const [isPending, startTransition] = useTransition();

  const filtered = outfits.filter((o) => {
    if (!showRejected && o.isRejected) return false;
    if (selectedScenario !== 'all' && o.scenarioId !== selectedScenario) return false;
    return true;
  });

  function toggleTag(tag: RejectionReason) {
    setRejectTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  function submitReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    startTransition(async () => {
      await rejectOutfit(rejectTarget.id, rejectText, rejectTags);
      setRejectTarget(null);
      setRejectText('');
      setRejectTags([]);
    });
  }

  const activeCount = outfits.filter((o) => !o.isRejected).length;

  return (
    <div className="space-y-5">
      {/* Horizontal scenario chips */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedScenario('all')}
          className={`tabular-nums shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
            selectedScenario === 'all'
              ? 'bg-[var(--ink)] text-[var(--bg)]'
              : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
          }`}
        >
          All · {activeCount}
        </button>
        {scenarios.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelectedScenario(s.id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
              selectedScenario === s.id
                ? 'bg-[var(--ink)] text-[var(--bg)]'
                : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
          No outfits yet
        </div>
      ) : (
        <div className="space-y-7">
          {filtered.map((outfit) => (
            <article key={outfit.id} className={`space-y-2.5 ${outfit.isRejected ? 'opacity-50' : ''}`}>
              {/* Photo-first media */}
              <div className="relative overflow-hidden rounded-2xl bg-[var(--surface)]">
                {outfit.tryonUrl ? (
                  <img
                    src={outfit.tryonUrl}
                    alt={outfit.name || `#${outfit.outfitNumber}`}
                    className="aspect-[4/5] w-full object-cover"
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-1 p-1.5">
                    {outfit.pieces.slice(0, 4).map((p) => (
                      <div
                        key={`${outfit.id}-${p.role}-${p.itemId}`}
                        className="relative aspect-square overflow-hidden rounded-xl bg-[var(--bg)]"
                      >
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.shortName || p.name}
                            className="h-full w-full object-contain p-2"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center p-2 text-center text-[11px] font-medium text-[var(--ink-muted)]">
                            {p.shortName || p.category}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {outfit.tryonUrl && (
                  <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                    Try-on
                  </span>
                )}

                {/* Minimal corner lock/reject icons */}
                <div className="absolute right-3 top-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={outfit.isLocked ? 'Unlock' : 'Lock'}
                    disabled={isPending || outfit.isRejected}
                    onClick={() =>
                      startTransition(() => toggleOutfitLock(outfit.id, !outfit.isLocked))
                    }
                    className={`flex h-9 w-9 items-center justify-center rounded-full shadow-sm backdrop-blur-sm transition active:scale-95 ${
                      outfit.isLocked
                        ? 'bg-[var(--positive)] text-white'
                        : 'bg-[var(--bg)]/90 text-[var(--ink)]'
                    }`}
                  >
                    {outfit.isLocked ? <LockIcon size={16} /> : <UnlockIcon size={16} />}
                  </button>
                  {!outfit.isRejected && (
                    <button
                      type="button"
                      aria-label="Reject"
                      disabled={isPending}
                      onClick={() => {
                        setRejectTarget(outfit);
                        setRejectText('');
                        setRejectTags([]);
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg)]/90 text-[var(--ink-muted)] shadow-sm backdrop-blur-sm transition hover:text-[var(--caution)] active:scale-95"
                    >
                      <CloseIcon size={16} />
                    </button>
                  )}
                </div>
              </div>

              {/* Minimal metadata */}
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <h2 className="truncate text-[14px] font-semibold tracking-[-0.01em]">
                    {outfit.name || `Look #${outfit.outfitNumber}`}
                  </h2>
                  <p className="tabular-nums truncate text-[13px] text-[var(--ink-muted)]">
                    #{outfit.outfitNumber} · {outfit.scenarioName} · {outfit.pieces.length} pieces
                  </p>
                </div>
                {outfit.isLocked && (
                  <span className="shrink-0 rounded-full bg-[var(--positive-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--positive)]">
                    Locked
                  </span>
                )}
                {outfit.isRejected && (
                  <span className="shrink-0 rounded-full bg-[var(--caution-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--caution)]">
                    Rejected
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {outfits.some((o) => o.isRejected) && (
        <div className="pt-2 text-center">
          <button
            type="button"
            onClick={() => setShowRejected((v) => !v)}
            className="text-[12px] font-semibold text-[var(--ink-muted)] underline underline-offset-4"
          >
            {showRejected ? 'Hide rejected' : 'Show rejected'}
          </button>
        </div>
      )}

      {/* Reject Sheet */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px]"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={submitReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-t-3xl bg-[var(--bg)] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-[0_-6px_24px_rgba(0,0,0,0.12)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Reject #{rejectTarget.outfitNumber}</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setRejectTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface)]"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {REJECTION_REASONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
                    rejectTags.includes(tag)
                      ? 'bg-[var(--caution)] text-white'
                      : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={rejectText}
              onChange={(e) => setRejectText(e.target.value)}
              placeholder="Note (optional)"
              className="w-full resize-none rounded-xl border border-[var(--line-strong)] bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--ink)]"
            />
            <button
              type="submit"
              disabled={isPending}
              className="w-full rounded-xl bg-[var(--caution)] py-3 text-[14px] font-semibold text-white disabled:opacity-50"
            >
              Reject
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
