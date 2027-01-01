'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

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

export function AdminEvalReview() {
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
    <div className="adm">
      <div className="row">
        <div>
          <h1>Eval Review</h1>
          <p className="sub">
            {cases.length} proposed waiting · {weeklyWaiting} added this week
          </p>
        </div>
        <div className="acts">
          <button type="button" className="ui-button" onClick={() => void load()} disabled={loading}>
            Refresh
          </button>
          <Link href="/" className="ui-button">
            ← App
          </Link>
        </div>
      </div>


      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}

      {loading ? (
        <p className="sub">Loading proposed cases…</p>
      ) : cases.length === 0 ? (
        <div className="none">
          No proposed eval cases waiting for approval.
        </div>
      ) : (
        <div className="stack">
          {cases.map((c) => {
            const aiVal = c.inputSnapshot?.aiValue ?? null;
            return (
              <article key={c.id} className="card">
                <div className="row">
                  <div className="acts">
                    <span className="tag">
                      {c.sourceKind}
                    </span>
                    <span className="tiny">{c.job}</span>
                    <span className="tiny">priority {c.priority}</span>
                  </div>
                  <span className="fine">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </span>
                </div>

                {c.notes && <p className="name">{c.notes}</p>}

                <div className="two">
                  <div className="pair">
                    <p className="cap">AI value</p>
                    <pre>
                      {summarizeJson(aiVal)}
                    </pre>
                  </div>
                  <div className="pair">
                    <p className="cap">Correction / Gold label</p>
                    <pre>
                      {summarizeJson(c.goldLabel)}
                    </pre>
                  </div>
                </div>

                <div className="acts">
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
