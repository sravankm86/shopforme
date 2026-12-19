'use client';

import { useState, useTransition } from 'react';
import {
  CheckIcon,
  CloseIcon,
  ExternalLinkIcon,
  HeartIcon,
  LightbulbIcon,
} from '@/components/Icons';
import { updateInsightStatus, updateItemDecision, updateItemStage } from '@/lib/actions';
import {
  formatMoney,
  type ActivityDTO,
  type InsightDTO,
  type InsightStatus,
  type ItemCardDTO,
} from '@/lib/types';

interface Props {
  insights: InsightDTO[];
  watchlist: ItemCardDTO[];
  runs: ActivityDTO[];
}

type Tab = 'watchlist' | 'insights' | 'discovery';

export function ShoppingClient({ insights, watchlist, runs }: Props) {
  const [tab, setTab] = useState<Tab>('watchlist');
  const [isPending, startTransition] = useTransition();

  const openInsights = insights.filter((i) => i.status === 'Open').length;

  function setInsight(id: string, status: InsightStatus) {
    startTransition(() => updateInsightStatus(id, status));
  }

  return (
    <div className="space-y-4">
      {/* Segmented pill tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-full bg-[var(--surface)] p-1 text-[12px] font-semibold">
        <button
          type="button"
          onClick={() => setTab('watchlist')}
          className={`tabular-nums rounded-full py-1.5 transition ${
            tab === 'watchlist'
              ? 'bg-[var(--bg)] text-[var(--ink)] shadow-sm'
              : 'text-[var(--ink-muted)]'
          }`}
        >
          Saved · {watchlist.length}
        </button>
        <button
          type="button"
          onClick={() => setTab('insights')}
          className={`tabular-nums rounded-full py-1.5 transition ${
            tab === 'insights'
              ? 'bg-[var(--bg)] text-[var(--ink)] shadow-sm'
              : 'text-[var(--ink-muted)]'
          }`}
        >
          Gaps · {openInsights}
        </button>
        <button
          type="button"
          onClick={() => setTab('discovery')}
          className={`tabular-nums rounded-full py-1.5 transition ${
            tab === 'discovery'
              ? 'bg-[var(--bg)] text-[var(--ink)] shadow-sm'
              : 'text-[var(--ink-muted)]'
          }`}
        >
          Runs · {runs.length}
        </button>
      </div>

      {/* Watchlist */}
      {tab === 'watchlist' && (
        <div className="space-y-4">
          {watchlist.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
              Watchlist is empty
            </div>
          ) : (
            watchlist.map((item) => (
              <article
                key={item.id}
                className="flex gap-3.5 border-b border-[var(--line)] pb-4 last:border-b-0"
              >
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-[var(--surface)] p-2">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.shortName || item.name}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-[var(--ink-muted)]">
                      {item.category}
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div className="space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-[14px] font-semibold tracking-[-0.01em]">
                        {item.shortName || item.name}
                      </h3>
                      {item.recommendation && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.recommendation === 'Buy'
                              ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                              : 'bg-[var(--surface)] text-[var(--ink-muted)]'
                          }`}
                        >
                          {item.recommendation}
                        </span>
                      )}
                    </div>
                    <p className="tabular-nums truncate text-[12px] text-[var(--ink-muted)]">
                      {[item.brandName, formatMoney(item.priceCents, item.currency), item.sizeLabel]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 pt-2">
                    <button
                      type="button"
                      aria-label="Like"
                      disabled={isPending}
                      onClick={() => startTransition(() => updateItemDecision(item.id, 'Liked'))}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                        item.decision === 'Liked'
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--line-strong)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <HeartIcon size={15} filled={item.decision === 'Liked'} />
                    </button>
                    <button
                      type="button"
                      aria-label="Pass"
                      disabled={isPending}
                      onClick={() => startTransition(() => updateItemDecision(item.id, 'Passed'))}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                        item.decision === 'Passed'
                          ? 'border-[var(--caution)] bg-[var(--caution-soft)] text-[var(--caution)]'
                          : 'border-[var(--line-strong)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <CloseIcon size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(() => updateItemStage(item.id, 'ordered', 'Unconfirmed'))
                      }
                      className="rounded-full border border-[var(--line-strong)] px-3 py-1.5 text-[11px] font-semibold"
                    >
                      Ordered
                    </button>
                    {item.productUrl && (
                      <a
                        href={item.productUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open link"
                        className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                      >
                        <ExternalLinkIcon size={15} />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* Insights / Gaps */}
      {tab === 'insights' && (
        <div className="space-y-3">
          {insights.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">No gaps</div>
          ) : (
            insights.map((ins) => (
              <article
                key={ins.id}
                className="space-y-2.5 border-b border-[var(--line)] pb-4 last:border-b-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <LightbulbIcon size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold leading-snug">{ins.problem}</p>
                      <p className="text-[12px] text-[var(--ink-muted)]">
                        {[ins.scenarioName, ins.category, ins.weatherBand].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                    {ins.status}
                  </span>
                </div>
                {ins.status === 'Open' && (
                  <div className="flex gap-2 pl-6">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setInsight(ins.id, 'Accepted')}
                      className="flex items-center gap-1 rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--bg)]"
                    >
                      <CheckIcon size={13} />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setInsight(ins.id, 'Rejected')}
                      className="rounded-full border border-[var(--line-strong)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink-muted)]"
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setInsight(ins.id, 'Closed')}
                      className="rounded-full px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-muted)]"
                    >
                      Close
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* Agent runs */}
      {tab === 'discovery' && (
        <div className="divide-y divide-[var(--line)]">
          {runs.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">No runs yet</div>
          ) : (
            runs.map((run) => (
              <div key={run.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">
                    {run.title || run.jobName || 'Run'}
                  </p>
                  <p className="tabular-nums truncate text-[12px] text-[var(--ink-muted)]">
                    {run.inputTokens + run.outputTokens} tok ·{' '}
                    {new Date(run.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  {run.status}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
