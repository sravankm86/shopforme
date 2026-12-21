'use client';

// REMOVE WITH OUTFIT_COMPARE_MODELS
import { useEffect, useState } from 'react';

interface ModelStats {
  modelSlot: 'A' | 'B';
  modelName: string;
  generates: number;
  looksMade: number;
  looksRejectedByGate: number;
  passRate: number;
  looksSeen: number;
  keptRate: number;
  hiddenRate: number;
  editedRate: number;
  looksWithNote: number;
  ties: number;
  avgCostPerGenerate: number;
  avgCostPerLook?: number;
  avgSecondsPerGenerate: number;
  failedGenerates: number;
}

interface CompareNote {
  outfitId: string | null;
  outfitName: string;
  modelSlot: 'A' | 'B';
  modelName: string;
  note: string;
  createdAt: string;
}

interface CompareSummaryResponse {
  models: ModelStats[];
  earlier?: ModelStats[];
  baseline: {
    modelName: string;
    looksSeen: number;
    keptRate: number;
    hiddenRate: number;
  };
  notes: CompareNote[];
}

function pct(v: number): string {
  return `${Math.round(v)}%`;
}

export function OutfitCompareSummary() {
  const [data, setData] = useState<CompareSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/evals/outfit-compare/summary')
      .then(async (res) => {
        const json = (await res.json()) as CompareSummaryResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not load outfit compare summary');
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Load failed');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const modelA = data?.models.find((m) => m.modelSlot === 'A');
  const modelB = data?.models.find((m) => m.modelSlot === 'B');

  return (
    <section
      aria-label="Outfit model test"
      style={{
        border: '1px solid var(--line, #e5e5e0)',
        borderRadius: 12,
        padding: 16,
        marginBottom: 20,
        background: '#fff',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Outfit model test</h2>
      </div>

      {loading && <p style={{ fontSize: 13, color: 'var(--muted, #666)', marginTop: 10 }}>Loading…</p>}
      {error && <p style={{ fontSize: 13, color: '#b91c1c', marginTop: 10 }}>{error}</p>}

      {data && modelA && modelB && (
        <>
          <div style={{ overflowX: 'auto', marginTop: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--line, #e5e5e0)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 8px' }} />
                  <th style={{ padding: '6px 8px' }}>{modelA.modelName}</th>
                  <th style={{ padding: '6px 8px' }}>{modelB.modelName}</th>
                </tr>
              </thead>
              <tbody>
                <Row label="Generates" a={String(modelA.generates)} b={String(modelB.generates)} />
                <Row label="Looks made / passed gate" a={`${modelA.looksMade} / ${pct(modelA.passRate)}`} b={`${modelB.looksMade} / ${pct(modelB.passRate)}`} />
                <Row label="Looks seen" a={String(modelA.looksSeen)} b={String(modelB.looksSeen)} />
                <Row label="Kept rate" a={pct(modelA.keptRate)} b={pct(modelB.keptRate)} />
                <Row label="Hidden rate" a={pct(modelA.hiddenRate)} b={pct(modelB.hiddenRate)} />
                <Row label="Edited rate" a={pct(modelA.editedRate)} b={pct(modelB.editedRate)} />
                <Row label="Looks with a note" a={String(modelA.looksWithNote)} b={String(modelB.looksWithNote)} />
                <Row label="Ties (same look from both)" a={String(modelA.ties)} b={String(modelB.ties)} />
                <Row label="Avg cost per Generate" a={`$${modelA.avgCostPerGenerate.toFixed(3)}`} b={`$${modelB.avgCostPerGenerate.toFixed(3)}`} />
                <Row label="Avg cost per look" a={`$${(modelA.avgCostPerLook ?? 0).toFixed(4)}`} b={`$${(modelB.avgCostPerLook ?? 0).toFixed(4)}`} />
                <Row label="Avg seconds per Generate" a={`${modelA.avgSecondsPerGenerate.toFixed(1)}s`} b={`${modelB.avgSecondsPerGenerate.toFixed(1)}s`} />
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted, #666)' }}>
            Reference (not blind, last 30 days, {data.baseline.modelName}): {data.baseline.looksSeen} seen · Kept {pct(data.baseline.keptRate)} · Hidden {pct(data.baseline.hiddenRate)}
          </div>

          {(data.earlier?.length ?? 0) > 0 && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted, #666)' }}>
              {data.earlier!.map((m) => (
                <div key={`${m.modelSlot}-${m.modelName}`} style={{ marginTop: 4 }}>
                  Earlier in slot {m.modelSlot} ({m.modelName}): {m.generates} Generates · {m.looksSeen} seen · Kept {pct(m.keptRate)} · Hidden {pct(m.hiddenRate)} · ${m.avgCostPerGenerate.toFixed(3)} per Generate
                </div>
              ))}
            </div>
          )}

          {data.notes.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700 }}>Notes</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.notes.map((n, idx) => (
                  <div
                    key={`${n.outfitId ?? 'look'}-${idx}`}
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line, #f0f0ec)' : 'none',
                      paddingTop: idx > 0 ? 8 : 0,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      {n.outfitName} · {n.modelName}
                    </div>
                    <div style={{ marginTop: 2 }}>{n.note}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Row({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <tr style={{ borderBottom: '1px solid var(--line, #f2f2ee)' }}>
      <td style={{ padding: '6px 8px', color: 'var(--muted, #555)' }}>{label}</td>
      <td style={{ padding: '6px 8px', fontVariantNumeric: 'tabular-nums' }}>{a}</td>
      <td style={{ padding: '6px 8px', fontVariantNumeric: 'tabular-nums' }}>{b}</td>
    </tr>
  );
}
