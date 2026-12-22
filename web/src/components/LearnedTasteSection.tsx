'use client';

import { useCallback, useEffect, useState } from 'react';

interface TasteLineRow {
  id: string;
  statement: string;
  direction: '+' | '-';
  status: 'active' | 'fading' | 'expired';
  lowConfidence: boolean;
  override: 'none' | 'confirmed' | 'rejected';
  evidence?: { keptCount?: number; hiddenCount?: number; finickyHiddenCount?: number };
}

export function LearnedTasteSection({ userId }: { userId: string }) {
  const [lines, setLines] = useState<TasteLineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/taste?userId=${encodeURIComponent(userId)}`);
      const json = (await res.json()) as { lines?: TasteLineRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not load learned taste');
      setLines(json.lines ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, action: 'confirm' | 'reject' | 'make_rule') {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/taste/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Update failed');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <details className="settings-section">
      <summary className="mrow">What I&apos;ve learned</summary>
      <div className="space-y-2 p-2">
        {loading && <p className="text-xs opacity-70">Loading…</p>}
        {error && <p className="text-xs text-red-600">{error}</p>}
        {!loading && !lines.length && (
          <p className="text-xs opacity-70">No learned taste lines yet. Keep or hide outfits with a reason to teach it.</p>
        )}
        {lines.map((line) => (
          <div key={line.id} className="ui-panel space-y-1.5">
            <div className="text-xs font-semibold">
              {line.direction === '+' ? 'Prefer' : 'Avoid'}: {line.statement}
              {line.lowConfidence ? ' (low confidence)' : ''}
              {line.status === 'fading' ? ' (fading)' : ''}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="chip"
                disabled={busyId === line.id || line.override === 'confirmed'}
                onClick={() => void act(line.id, 'confirm')}
              >
                {line.override === 'confirmed' ? 'Confirmed' : "That's right"}
              </button>
              <button
                type="button"
                className="chip"
                disabled={busyId === line.id}
                onClick={() => void act(line.id, 'reject')}
              >
                Not true
              </button>
              <button
                type="button"
                className="chip"
                disabled={busyId === line.id}
                onClick={() => void act(line.id, 'make_rule')}
              >
                Make it a rule
              </button>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
