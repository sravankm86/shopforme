'use client';

// REMOVE WITH TRYON_BLIND_GRADING
import { useEffect, useState } from 'react';

interface ModelSummaryRow {
  modelKey: 'nb3' | 'muse' | 'gpt';
  modelName: string;
  setsGraded: number;
  imagesGraded: number;
  faceMatchRate: number;
  clothesMatchRate: number;
  avgOverall: number;
  pickedAsBestRate: number;
  failedGenerations: number;
  avgCostPerImage: number;
  avgSecondsPerImage: number;
}

interface SummaryNote {
  setId: string;
  label: string;
  modelKey: 'nb3' | 'muse' | 'gpt';
  modelName: string;
  mediaAssetId: string | null;
  note: string;
  gradedAt: string;
}

interface PairSummary {
  pair: string;
  title: string;
  totalOutfitsGraded: number;
  totalImagesGraded: number;
  models: ModelSummaryRow[];
  notes: SummaryNote[];
}

interface SummaryResponse {
  totalOutfitsGraded: number;
  totalImagesGraded: number;
  models: ModelSummaryRow[];
  notes: SummaryNote[];
  current?: PairSummary | null;
  earlier?: PairSummary[];
  recentFailures?: { at: string; modelName: string; reason: string }[];
}

function pct(v: number): string {
  return `${Math.round(v)}%`;
}

export function TryonGradingSummary() {
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/evals/tryon-grading/summary')
      .then(async (res) => {
        const json = (await res.json()) as SummaryResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not load try-on grading summary');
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

  const current: PairSummary | null = data
    ? data.current ?? {
        pair: '',
        title: 'Current test',
        totalOutfitsGraded: data.totalOutfitsGraded,
        totalImagesGraded: data.totalImagesGraded,
        models: data.models,
        notes: data.notes,
      }
    : null;
  const earlier = data?.earlier ?? [];

  return (
    <section
      aria-label="Try-on model test"
      style={{
        border: '1px solid var(--line, #e5e5e0)',
        borderRadius: 12,
        padding: 16,
        marginBottom: 20,
        background: '#fff',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Try-on model test</h2>
        {current && (
          <div style={{ fontSize: 12, color: 'var(--muted, #666)' }}>
            Graded so far: {current.totalOutfitsGraded} outfits, {current.totalImagesGraded} images
          </div>
        )}
      </div>

      {loading && <p style={{ fontSize: 13, color: 'var(--muted, #666)', marginTop: 10 }}>Loading…</p>}
      {error && <p style={{ fontSize: 13, color: '#b91c1c', marginTop: 10 }}>{error}</p>}

      {current && <PairTable pair={current} />}

      {(data?.recentFailures?.length ?? 0) > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Recent failed images</h3>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: 'var(--muted, #666)' }}>
            {data!.recentFailures!.map((f, idx) => (
              <li key={`${f.at}-${idx}`} style={{ marginTop: 4 }}>
                {new Date(f.at).toLocaleString()} · {f.modelName}: {f.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {earlier.length > 0 && (
        <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--line, #e5e5e0)' }}>
          {earlier.map((p) => (
            <div key={p.pair} style={{ marginTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Earlier test: {p.title}</h3>
                <div style={{ fontSize: 12, color: 'var(--muted, #666)' }}>
                  {p.totalOutfitsGraded} outfits, {p.totalImagesGraded} images
                </div>
              </div>
              <PairTable pair={p} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PairTable({ pair }: { pair: PairSummary }) {
  const modelA = pair.models[0];
  const modelB = pair.models[1];
  if (!modelA || !modelB) return null;

  return (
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
            <Row label="Sets graded" a={String(modelA.setsGraded)} b={String(modelB.setsGraded)} />
            <Row label="Face Match rate" a={pct(modelA.faceMatchRate)} b={pct(modelB.faceMatchRate)} />
            <Row label="Clothes Match rate" a={pct(modelA.clothesMatchRate)} b={pct(modelB.clothesMatchRate)} />
            <Row label="Avg overall" a={modelA.avgOverall.toFixed(1)} b={modelB.avgOverall.toFixed(1)} />
            <Row label="Picked as best (heart)" a={pct(modelA.pickedAsBestRate)} b={pct(modelB.pickedAsBestRate)} />
            <Row label="Failed generations" a={String(modelA.failedGenerations)} b={String(modelB.failedGenerations)} />
            <Row label="Avg cost per image" a={`$${modelA.avgCostPerImage.toFixed(3)}`} b={`$${modelB.avgCostPerImage.toFixed(3)}`} />
            <Row label="Avg seconds per image" a={`${modelA.avgSecondsPerImage.toFixed(1)}s`} b={`${modelB.avgSecondsPerImage.toFixed(1)}s`} />
          </tbody>
        </table>
      </div>

      {pair.notes.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700 }}>Notes</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pair.notes.map((n, idx) => (
              <div
                key={`${n.setId}-${n.label}-${idx}`}
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                  borderTop: idx > 0 ? '1px solid var(--line, #f0f0ec)' : 'none',
                  paddingTop: idx > 0 ? 8 : 0,
                  fontSize: 12,
                }}
              >
                {n.mediaAssetId && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/media/${n.mediaAssetId}`}
                    alt=""
                    style={{ width: 40, height: 52, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }}
                  />
                )}
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {n.modelName} · Set {n.setId.slice(0, 6)} · {n.label}
                  </div>
                  <div style={{ marginTop: 2 }}>{n.note}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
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
