'use client';

import { useState, useTransition } from 'react';
import { CloseIcon, ExternalLinkIcon, SearchIcon } from '@/components/Icons';
import { updateItemStage, updateItemStatus } from '@/lib/actions';
import {
  formatMoney,
  GARMENT_CATEGORIES,
  PIECE_STATUSES,
  type ItemCardDTO,
  type ItemStage,
  type PieceStatus,
} from '@/lib/types';

interface Props {
  items: ItemCardDTO[];
}

const STAGES: { key: ItemStage; label: string }[] = [
  { key: 'owned', label: 'Owned' },
  { key: 'ordered', label: 'Ordered' },
  { key: 'archived', label: 'Archived' },
];

export function WardrobeClient({ items }: Props) {
  const [stage, setStage] = useState<ItemStage>('owned');
  const [category, setCategory] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [activeItem, setActiveItem] = useState<ItemCardDTO | null>(null);
  const [isPending, startTransition] = useTransition();

  const q = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (item.stage !== stage) return false;
    if (category !== 'all' && item.category !== category) return false;
    if (q) {
      const hay = `${item.brandName} ${item.name} ${item.shortName} ${item.color}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  function handleStatus(itemId: string, nextStatus: PieceStatus) {
    startTransition(async () => {
      await updateItemStatus(itemId, nextStatus);
      setActiveItem(null);
    });
  }

  function handleStage(itemId: string, nextStage: ItemStage) {
    startTransition(async () => {
      await updateItemStage(itemId, nextStage, nextStage === 'owned' ? 'Kept' : undefined);
      setActiveItem(null);
    });
  }

  return (
    <div className="space-y-4">
      {/* Segmented stage pills */}
      <div className="grid grid-cols-3 gap-1 rounded-full bg-[var(--surface)] p-1 text-[12px] font-semibold">
        {STAGES.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setStage(s.key)}
            className={`tabular-nums rounded-full py-1.5 transition ${
              stage === s.key
                ? 'bg-[var(--bg)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)]'
            }`}
          >
            {s.label} · {items.filter((i) => i.stage === s.key).length}
          </button>
        ))}
      </div>

      {/* Search pill */}
      <div className="relative">
        <SearchIcon
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          className="w-full rounded-full border border-[var(--line-strong)] bg-transparent py-2.5 pl-10 pr-4 text-[14px] outline-none focus:border-[var(--ink)]"
        />
      </div>

      {/* Category chips */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold transition ${
            category === 'all'
              ? 'bg-[var(--ink)] text-[var(--bg)]'
              : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
          }`}
        >
          All
        </button>
        {GARMENT_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold transition ${
              category === cat
                ? 'bg-[var(--ink)] text-[var(--bg)]'
                : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Borderless 2-col listing grid */}
      {filtered.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
          No {stage} pieces
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveItem(item)}
              className="group space-y-2 text-left active:scale-[0.98]"
            >
              <div className="aspect-square overflow-hidden rounded-2xl bg-[var(--surface)] p-2">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.shortName || item.name}
                    className="h-full w-full object-contain transition group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[11px] font-medium text-[var(--ink-muted)]">
                    {item.category}
                  </div>
                )}
              </div>
              <div className="space-y-0.5 px-0.5">
                <p className="truncate text-[13px] font-semibold leading-snug tracking-[-0.01em]">
                  {item.shortName || item.name}
                </p>
                <p className="truncate text-[12px] text-[var(--ink-muted)]">
                  {[item.brandName, item.color, item.sizeLabel].filter(Boolean).join(' · ') ||
                    item.layer}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Detail Sheet */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px]"
          onClick={() => setActiveItem(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-t-3xl bg-[var(--bg)] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-[0_-6px_24px_rgba(0,0,0,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold tracking-[-0.015em]">
                  {activeItem.name}
                </h2>
                <p className="tabular-nums text-[13px] text-[var(--ink-muted)]">
                  {[
                    activeItem.brandName,
                    activeItem.color,
                    activeItem.sizeLabel,
                    formatMoney(activeItem.priceCents, activeItem.currency),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setActiveItem(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface)]"
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {activeItem.stage === 'ordered' && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleStage(activeItem.id, 'owned')}
                className="w-full rounded-xl bg-[var(--positive)] py-2.5 text-[14px] font-semibold text-white"
              >
                Mark Kept
              </button>
            )}

            <div className="flex flex-wrap gap-1.5">
              {PIECE_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={isPending}
                  onClick={() => handleStatus(activeItem.id, st)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                    activeItem.status === st
                      ? 'bg-[var(--ink)] text-[var(--bg)]'
                      : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {activeItem.productUrl && (
              <a
                href={activeItem.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line-strong)] py-2.5 text-[13px] font-semibold"
              >
                <span>Open link</span>
                <ExternalLinkIcon size={14} />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
