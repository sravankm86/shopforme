'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
// REMOVE WITH TRYON_BLIND_GRADING
import { TryonGradingSummary } from './TryonGradingSummary';
// REMOVE WITH OUTFIT_COMPARE_MODELS
import { OutfitCompareSummary } from './OutfitCompareSummary';

interface EvalCaseRow {
  id: string;
  job: string;
  sourceKind: string;
  status: string;
  isHoldout: boolean;
  priority: number;
  sliceTags: Record<string, unknown>;
  inputSnapshot: Record<string, unknown>;
  goldLabel: Record<string, unknown>;
  notes: string;
  createdAt: string;
}

function summarizeJson(value: unknown): string {
  if (value === null || value === undefined) return '—';
  try {
    return JSON.stringify(value, null, 2).slice(0, 600);
  } catch {
    return String(value);
  }
}

export function AdminEvalReview({
  // REMOVE WITH TRYON_BLIND_GRADING
  showTryonGrading = false,
  // REMOVE WITH OUTFIT_COMPARE_MODELS
  showOutfitCompare = false,
}: {
  // REMOVE WITH TRYON_BLIND_GRADING
  showTryonGrading?: boolean;
  // REMOVE WITH OUTFIT_COMPARE_MODELS
  showOutfitCompare?: boolean;
}) {
  const [cases, setCases] = useState<EvalCaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/evals/cases?status=proposed');
      const json = (await res.json()) as { ok?: boolean; cases?: EvalCaseRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not load harvested cases');
      setCases(json.cases ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string, status: 'approved' | 'rejected') {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/evals/cases/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Update failed');
      setCases((prev) => prev.filter((c) => c.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setBusyId(null);
    }
  }

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weeklyWaiting = cases.filter((c) => new Date(c.createdAt).getTime() >= weekAgo).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Eval Review</h1>
          <p className="text-sm text-[var(--muted)]">
            {cases.length} proposed waiting · {weeklyWaiting} added this week
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="ui-button" onClick={() => void load()} disabled={loading}>
            Refresh
          </button>
          <Link href="/" className="ui-button">
            ← App
          </Link>
        </div>
      </div>

      {/* REMOVE WITH TRYON_BLIND_GRADING */}
      {showTryonGrading && <TryonGradingSummary />}
      {/* REMOVE WITH OUTFIT_COMPARE_MODELS */}
      {showOutfitCompare && <OutfitCompareSummary />}

      {error && (
        <p role="alert" className="rounded-xl border border-[var(--caution)] bg-[var(--caution-soft)] p-3 text-sm text-[var(--caution)]">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-[var(--muted)]">Loading proposed cases…</p>
      ) : cases.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-white p-8 text-center text-sm text-[var(--muted)] dark:bg-[var(--bg)]">
          No proposed eval cases waiting for approval.
        </div>
      ) : (
        <div className="space-y-4">
          {cases.map((c) => {
            const aiVal = c.inputSnapshot?.aiValue ?? null;
            return (
              <article key={c.id} className="space-y-3 rounded-2xl border border-[var(--border)] bg-white p-4 dark:bg-[var(--bg)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold">
                      {c.sourceKind}
                    </span>
                    <span className="text-xs text-[var(--muted)]">{c.job}</span>
                    <span className="text-xs text-[var(--muted)]">priority {c.priority}</span>
                  </div>
                  <span className="text-[11px] text-[var(--muted)]">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </span>
                </div>

                {c.notes && <p className="text-sm font-medium">{c.notes}</p>}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">AI value</p>
                    <pre className="overflow-x-auto rounded-xl bg-[var(--surface)] p-2.5 text-[11px] leading-relaxed">
                      {summarizeJson(aiVal)}
                    </pre>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Correction / Gold label</p>
                    <pre className="overflow-x-auto rounded-xl bg-[var(--surface)] p-2.5 text-[11px] leading-relaxed">
                      {summarizeJson(c.goldLabel)}
                    </pre>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    className="ui-button"
                    disabled={busyId !== null}
                    onClick={() => void decide(c.id, 'rejected')}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-primary"
                    disabled={busyId !== null}
                    onClick={() => void decide(c.id, 'approved')}
                  >
                    Approve
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
