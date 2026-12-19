'use client';

import { useState } from 'react';
import {
  categoryGlyph,
  formatMoney,
  isDiscoveryItem,
  mediaUrl,
  primaryMediaId,
  scenarioGlyph,
  shortPieceLabel,
} from './format';
import { OutfitCard } from './OutfitCard';
import { RejectionSheet } from './Sheets';
import {
  GARMENT_CATEGORIES,
  GARMENT_LAYERS,
  type GarmentCategory,
  type GarmentLayer,
  type InsightRecord,
  type InsightStatus,
  type ItemRecord,
  type OutfitRecord,
  type RejectionReason,
  type ScenarioRecord,
} from './types';

export function ShoppingTab({
  userId,
  items,
  outfits,
  insights,
  scenarios,
  itemById,
  scenarioById,
  onOpenAddWatchlist,
  onRefresh,
  onTriggerAgent,
  outfitCardHandlers,
}: {
  userId: string;
  items: ItemRecord[];
  outfits: OutfitRecord[];
  insights: InsightRecord[];
  scenarios: ScenarioRecord[];
  itemById: Map<string, ItemRecord>;
  scenarioById: Map<string, ScenarioRecord>;
  onOpenAddWatchlist: () => void;
  onRefresh: () => Promise<void>;
  onTriggerAgent: (
    job: 'judge_watchlist' | 'discover_shopping',
    extra?: { itemId?: string },
  ) => Promise<void>;
  outfitCardHandlers: {
    onToggleLock: (o: OutfitRecord) => Promise<void>;
    onOpenReject: (o: OutfitRecord) => void;
    onUndoReject: (o: OutfitRecord) => Promise<void>;
    onSaveNote: (o: OutfitRecord, note: string) => Promise<void>;
    onEdit: (o: OutfitRecord) => void;
    onGenerateTryon: (o: OutfitRecord) => Promise<void>;
  };
}) {
  const [subTab, setSubTab] = useState<'watchlist' | 'insights' | 'discovery'>('watchlist');
  const [selectedWatchlist, setSelectedWatchlist] = useState<ItemRecord | null>(null);
  const [rejectingItem, setRejectingItem] = useState<ItemRecord | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Insights form state
  const [insightFilter, setInsightFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [addingInsight, setAddingInsight] = useState(false);
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [insCategory, setInsCategory] = useState<GarmentCategory | ''>('');
  const [insLayer, setInsLayer] = useState<GarmentLayer | ''>('');
  const [insScenarioId, setInsScenarioId] = useState('');
  const [resolvingInsight, setResolvingInsight] = useState<InsightRecord | null>(null);

  const openInsightsCount = insights.filter((g) => g.status === 'Open' || g.status === 'Accepted').length;
  const watchlistAll = items.filter((i) => i.stage === 'watchlist');
  const discoveryItems = watchlistAll.filter(isDiscoveryItem);
  const regularWatchlist = watchlistAll.filter((i) => !isDiscoveryItem(i));

  async function patchItem(id: string, body: Record<string, unknown>, label: string) {
    setBusyKey(`${id}:${label}`);
    setError(null);
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update watchlist item');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyKey(null);
    }
  }

  async function patchInsight(id: string, body: Record<string, unknown>) {
    setBusyKey(`ins:${id}`);
    setError(null);
    try {
      const res = await fetch(`/api/insights/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update insight');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyKey(null);
    }
  }

  async function createInsight() {
    if (!problem.trim()) return;
    setBusyKey('new-insight');
    setError(null);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          problem: problem.trim(),
          solution: solution.trim(),
          category: insCategory || null,
          layer: insLayer || null,
          scenarioId: insScenarioId || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not create insight');
      setProblem('');
      setSolution('');
      setAddingInsight(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create insight');
    } finally {
      setBusyKey(null);
    }
  }

  // Watchlist Item Detail (Outfits tab uses shared OutfitCard!)
  if (selectedWatchlist) {
    const fresh = itemById.get(selectedWatchlist.id) ?? selectedWatchlist;
    const linkedOutfits = outfits.filter((o) => o.items.some((e) => e.itemId === fresh.id));
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSelectedWatchlist(null)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-white px-3.5 text-xs font-semibold dark:border-[var(--border)] dark:bg-[var(--bg)]"
        >
          ← Back to Shopping
        </button>

        <div className="space-y-2 rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium opacity-65">{fresh.brandName || fresh.category}</p>
              <h2 className="text-base font-semibold">{fresh.name}</h2>
            </div>
            {fresh.priceCents !== null && (
              <div className="text-right">
                <p className="text-sm font-semibold">{formatMoney(fresh.priceCents, fresh.currency)}</p>
                {fresh.originalPriceCents && fresh.originalPriceCents > fresh.priceCents && (
                  <p className="text-xs line-through opacity-50">
                    {formatMoney(fresh.originalPriceCents, fresh.currency)}
                  </p>
                )}
              </div>
            )}
          </div>
          {fresh.reason && (
            <p className="rounded-xl bg-[var(--surface)] p-2.5 text-xs leading-relaxed dark:bg-[var(--surface)]">
              {fresh.reason}
            </p>
          )}
          {fresh.productUrl && (
            <a
              href={fresh.productUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-xs font-semibold underline opacity-80"
            >
              Open product page ↗
            </a>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => patchItem(fresh.id, { stage: 'ordered' }, 'order')}
              className="h-10 rounded-xl bg-[var(--ink)] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
            >
              📦 Mark Ordered
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => patchItem(fresh.id, { stage: 'owned', status: 'Kept' }, 'own')}
              className="h-10 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold dark:border-[var(--line-strong)]"
            >
              ✓ Mark Owned
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => onTriggerAgent('judge_watchlist', { itemId: fresh.id })}
              className="h-10 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold dark:border-[var(--line-strong)]"
            >
              ✨ Judge (AI)
            </button>
          </div>
        </div>

        <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60">
          Tentative Outfits ({linkedOutfits.length})
        </h3>
        {linkedOutfits.length === 0 ? (
          <div className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center text-xs opacity-70 dark:border-[var(--border)] dark:bg-[var(--bg)]">
            No tentative outfits yet. Tap ✨ Judge (AI) above to style it with your closet.
          </div>
        ) : (
          <div className="space-y-4">
            {linkedOutfits.map((o) => (
              <OutfitCard
                key={o.id}
                outfit={o}
                scenario={scenarioById.get(o.scenarioId)}
                itemById={itemById}
                {...outfitCardHandlers}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  function renderProductCard(it: ItemRecord) {
    const thumb = primaryMediaId(it.media);
    const linkedOutfits = outfits.filter((o) => o.items.some((e) => e.itemId === it.id));
    const isLiked = it.decision === 'Liked';
    const isPassed = it.decision === 'Passed' || it.isRejected;

    return (
      <article
        key={it.id}
        className={`overflow-hidden rounded-3xl border bg-white dark:bg-[var(--bg)] ${
          isPassed
            ? 'border-red-300/60 opacity-80 dark:border-red-900/50'
            : 'border-[var(--border)] dark:border-[var(--border)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setSelectedWatchlist(it)}
          className="relative flex aspect-[16/10] w-full items-center justify-center bg-[var(--surface)] p-3 dark:bg-[var(--surface)]"
        >
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaUrl(thumb)}
              alt={it.name}
              loading="lazy"
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-5xl opacity-50">{categoryGlyph(it.category)}</span>
          )}
          <div className="absolute left-3 top-3 flex gap-1.5">
            {it.recommendation && (
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold text-white ${
                  it.recommendation === 'Buy' ? 'bg-emerald-600' : 'bg-zinc-700'
                }`}
              >
                AI: {it.recommendation}
              </span>
            )}
            {linkedOutfits.length > 0 && (
              <span className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] dark:bg-black/75 dark:text-white">
                {linkedOutfits.length} {linkedOutfits.length === 1 ? 'look' : 'looks'}
              </span>
            )}
          </div>
        </button>

        <div className="space-y-2.5 p-4">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedWatchlist(it)}
              className="min-w-0 text-left"
            >
              <p className="text-xs font-medium text-[var(--muted)] dark:text-[var(--muted)]">
                {it.brandName || it.category}
                {it.color ? ` · ${it.color}` : ''}
              </p>
              <h3 className="text-sm font-semibold leading-snug">{it.name}</h3>
            </button>
            {it.priceCents !== null && (
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold">{formatMoney(it.priceCents, it.currency)}</p>
                {it.originalPriceCents && it.originalPriceCents > it.priceCents && (
                  <p className="text-[11px] line-through opacity-50">
                    {formatMoney(it.originalPriceCents, it.currency)}
                  </p>
                )}
              </div>
            )}
          </div>

          {it.reason && (
            <p className="line-clamp-3 rounded-xl bg-[var(--surface)] px-3 py-2 text-xs leading-relaxed text-[#48484A] dark:bg-[var(--surface)] dark:text-[#D4D4D8]">
              {it.reason}
            </p>
          )}

          {/* Product-level actions (never silently mutates outfits) */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] pt-2.5 dark:border-[var(--border)]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => onTriggerAgent('judge_watchlist', { itemId: it.id })}
                className="flex h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 text-xs font-medium dark:border-[var(--line-strong)]"
              >
                ✨ Judge
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => patchItem(it.id, { stage: 'ordered' }, 'order')}
                className="flex h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 text-xs font-medium dark:border-[var(--line-strong)]"
              >
                📦 Ordered
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => patchItem(it.id, { stage: 'owned', status: 'Kept' }, 'own')}
                className="flex h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 text-xs font-medium dark:border-[var(--line-strong)]"
              >
                ✓ Owned
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {isPassed ? (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => patchItem(it.id, { decision: null, isRejected: false }, 'undo')}
                  className="h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold dark:border-[var(--line-strong)]"
                >
                  Undo
                </button>
              ) : (
                <button
                  type="button"
                  title="Pass on item"
                  disabled={busyKey !== null}
                  onClick={() => setRejectingItem(it)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-base hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  👎
                </button>
              )}
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => patchItem(it.id, { decision: isLiked ? null : 'Liked' }, 'like')}
                className={`flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-semibold ${
                  isLiked
                    ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                    : 'border border-[var(--border)] dark:border-[var(--line-strong)]'
                }`}
              >
                {isLiked ? '🔒 Liked' : '🤍 Like'}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  const visibleInsights = insights.filter((g) => {
    if (insightFilter === 'open') return g.status === 'Open' || g.status === 'Accepted';
    if (insightFilter === 'closed') return g.status === 'Closed' || g.status === 'Rejected';
    return true;
  });

  const activeScenarios = scenarios.filter((s) => s.isActive);
  const ownedItems = items.filter((i) => i.stage === 'owned' && i.status === 'Kept');

  return (
    <div className="space-y-4">
      {/* 3 Sub-tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--surface-hover)] p-1 dark:bg-[#202024]">
        <button
          type="button"
          onClick={() => setSubTab('watchlist')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'watchlist'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Watchlist ({regularWatchlist.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('insights')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'insights'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Insights {openInsightsCount > 0 ? `(${openInsightsCount})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('discovery')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'discovery'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Discovery ({discoveryItems.length})
        </button>
      </div>

      {error && (
        <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {/* WATCHLIST SUB-TAB */}
      {subTab === 'watchlist' && (
        <div className="space-y-3.5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenAddWatchlist}
              className="h-10 rounded-2xl bg-[var(--ink)] px-4 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
            >
              + Add Watchlist Item
            </button>
          </div>
          {regularWatchlist.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center text-xs opacity-70 dark:border-[var(--border)] dark:bg-[var(--bg)]">
              No active watchlist items yet. Paste a store link with + Add to evaluate it!
            </div>
          ) : (
            regularWatchlist.map(renderProductCard)
          )}
        </div>
      )}

      {/* INSIGHTS SUB-TAB */}
      {subTab === 'insights' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(['open', 'closed', 'all'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setInsightFilter(f)}
                  className={`h-9 rounded-full px-3 text-xs font-semibold capitalize ${
                    insightFilter === f
                      ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                      : 'border border-[var(--border)] bg-white dark:border-[var(--border)] dark:bg-[var(--bg)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAddingInsight((v) => !v)}
              className="h-9 rounded-full bg-[var(--ink)] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
            >
              + Gap
            </button>
          </div>

          {addingInsight && (
            <div className="space-y-2.5 rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]">
              <textarea
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                rows={2}
                placeholder="Wardrobe gap / problem..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <input
                value={solution}
                onChange={(e) => setSolution(e.target.value)}
                placeholder="Suggested solution (optional)"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={insScenarioId}
                  onChange={(e) => setInsScenarioId(e.target.value)}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
                >
                  <option value="">Any occasion</option>
                  {activeScenarios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={insCategory}
                  onChange={(e) => setInsCategory(e.target.value as GarmentCategory | '')}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
                >
                  <option value="">Any category</option>
                  {GARMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={insLayer}
                  onChange={(e) => setInsLayer(e.target.value as GarmentLayer | '')}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
                >
                  <option value="">Any layer</option>
                  {GARMENT_LAYERS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={busyKey === 'new-insight'}
                onClick={createInsight}
                className="h-10 w-full rounded-xl bg-[var(--ink)] text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
              >
                Save Gap Insight
              </button>
            </div>
          )}

          {visibleInsights.map((g) => {
            const sc = g.scenarioId ? scenarioById.get(g.scenarioId) : null;
            return (
              <div
                key={g.id}
                className="space-y-2.5 rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        g.status === 'Accepted'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : g.status === 'Open'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {g.status}
                    </span>
                    {sc && (
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 dark:bg-[var(--border)]">
                        {scenarioGlyph(sc)} {sc.name}
                      </span>
                    )}
                    {g.category && (
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 dark:bg-[var(--border)]">
                        {g.category}
                      </span>
                    )}
                    {g.layer && (
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 dark:bg-[var(--border)]">
                        {g.layer}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-sm font-semibold leading-snug">{g.problem}</p>
                {g.solution && (
                  <p className="text-xs leading-relaxed text-[var(--muted)] dark:text-[var(--muted)]">
                    {g.solution}
                  </p>
                )}
                {g.resolverItemIds.length > 0 && (
                  <p className="text-[11px] opacity-70">
                    Resolved by:{' '}
                    {g.resolverItemIds.map((id) => shortPieceLabel(itemById.get(id))).join(', ')}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(['Accepted', 'Closed', 'Rejected', 'Open'] as InsightStatus[])
                    .filter((st) => st !== g.status)
                    .slice(0, 3)
                    .map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyKey === `ins:${g.id}`}
                        onClick={() => patchInsight(g.id, { status: st })}
                        className="h-9 rounded-xl border border-[var(--border)] px-3 text-xs font-medium dark:border-[var(--line-strong)]"
                      >
                        {st === 'Accepted'
                          ? '✓ Accept'
                          : st === 'Closed'
                            ? 'Close'
                            : st === 'Rejected'
                              ? 'Reject'
                              : 'Reopen'}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setResolvingInsight(resolvingInsight?.id === g.id ? null : g)}
                    className="h-9 rounded-xl border border-[var(--border)] px-3 text-xs font-medium dark:border-[var(--line-strong)]"
                  >
                    Link Piece
                  </button>
                </div>

                {resolvingInsight?.id === g.id && (
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--border)] p-2 dark:border-[var(--line-strong)]">
                    {ownedItems.slice(0, 40).map((it) => {
                      const linked = g.resolverItemIds.includes(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            const next = linked
                              ? g.resolverItemIds.filter((x) => x !== it.id)
                              : [...g.resolverItemIds, it.id];
                            patchInsight(g.id, { resolverItemIds: next });
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs ${
                            linked ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]' : ''
                          }`}
                        >
                          <span className="truncate">{shortPieceLabel(it)}</span>
                          <span>{linked ? '✓' : '+'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* DISCOVERY SUB-TAB */}
      {subTab === 'discovery' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]">
            <div className="pr-3">
              <h3 className="text-sm font-semibold">Grounded Shopping Discovery</h3>
              <p className="text-xs opacity-70">
                Uses Gemini + Google Search against your open insights & favourite brands.
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => onTriggerAgent('discover_shopping')}
              className="h-10 shrink-0 rounded-2xl bg-[var(--ink)] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
            >
              ✨ Discover
            </button>
          </div>

          {discoveryItems.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center text-xs opacity-70 dark:border-[var(--border)] dark:bg-[var(--bg)]">
              No discovery picks yet. Tap ✨ Discover above to search live stores for your open gaps.
            </div>
          ) : (
            discoveryItems.map(renderProductCard)
          )}
        </div>
      )}

      {rejectingItem && (
        <RejectionSheet
          title={`Pass on "${shortPieceLabel(rejectingItem)}"`}
          initialReasons={rejectingItem.rejectionReasons}
          initialNote={rejectingItem.rejectReason}
          onClose={() => setRejectingItem(null)}
          onConfirm={async (reasons: RejectionReason[], note: string) => {
            await patchItem(
              rejectingItem.id,
              {
                decision: 'Passed',
                isRejected: true,
                rejectionReasons: reasons,
                rejectReason: note,
              },
              'pass',
            );
          }}
        />
      )}
    </div>
  );
}
