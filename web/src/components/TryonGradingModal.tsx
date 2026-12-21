'use client';

// REMOVE WITH TRYON_BLIND_GRADING
import { useEffect, useRef, useState } from 'react';
import { Icon } from './StylistIcons';
import type { ClientGradingCandidate, ClientGradingSet } from './types';

type MatchGrade = 'Match' | 'Close' | 'Off';
const MATCH_OPTIONS: MatchGrade[] = ['Match', 'Close', 'Off'];
const OVERALL_OPTIONS = [1, 2, 3, 4, 5] as const;

interface CandidateDraft {
  face: MatchGrade | null;
  clothes: MatchGrade | null;
  overall: number | null;
  note: string;
}

function emptyDraft(): CandidateDraft {
  return { face: null, clothes: null, overall: null, note: '' };
}

export function TryonGradingModal({
  gradingSet,
  onClose,
  onSaved,
}: {
  gradingSet: ClientGradingSet;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const candidates = gradingSet.candidates;
  const gradable = candidates.filter((c) => !c.failed && c.imageUrl);
  const [activeIndex, setActiveIndex] = useState(() => {
    const firstOk = candidates.findIndex((c) => !c.failed && c.imageUrl);
    return firstOk >= 0 ? firstOk : 0;
  });
  const [drafts, setDrafts] = useState<Record<string, CandidateDraft>>(() => {
    const init: Record<string, CandidateDraft> = {};
    for (const c of candidates) init[c.label] = emptyDraft();
    return init;
  });
  const [chosenLabel, setChosenLabel] = useState<ClientGradingCandidate['label'] | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedDone, setSavedDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setNoteOpen(false);
  }, [activeIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
      if (e.key === 'ArrowRight') setActiveIndex((i) => Math.min(candidates.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setActiveIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [candidates.length, onClose, saving]);

  const current = candidates[activeIndex] ?? candidates[0];
  const draft = current ? drafts[current.label] ?? emptyDraft() : emptyDraft();

  function updateDraft(label: string, patch: Partial<CandidateDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [label]: { ...(prev[label] ?? emptyDraft()), ...patch },
    }));
  }

  function isComplete(c: ClientGradingCandidate): boolean {
    if (c.failed || !c.imageUrl) return true;
    const d = drafts[c.label];
    return Boolean(d && d.face && d.clothes && d.overall);
  }

  const allGraded = gradable.length > 0 && gradable.every(isComplete);
  const canSave = allGraded && chosenLabel !== null && !saving;

  async function handleSave() {
    if (!canSave || !chosenLabel) return;
    setSaving(true);
    setError(null);
    try {
      const grades = candidates.map((c) => {
        const d = drafts[c.label] ?? emptyDraft();
        return {
          label: c.label,
          face: c.failed ? null : d.face,
          clothes: c.failed ? null : d.clothes,
          overall: c.failed ? null : d.overall,
          note: d.note.trim(),
          chosen: c.label === chosenLabel,
        };
      });
      const res = await fetch(`/api/tryon-grading/${encodeURIComponent(gradingSet.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grades, chosenLabel }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save grades');
      setSavedDone(true);
      await onSaved();
      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
      setSaving(false);
    }
  }

  function onTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(e: React.TouchEvent) {
    const start = touchStartX.current;
    touchStartX.current = null;
    if (start === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? start) - start;
    if (dx < -45) setActiveIndex((i) => Math.min(candidates.length - 1, i + 1));
    if (dx > 45) setActiveIndex((i) => Math.max(0, i - 1));
  }

  if (savedDone) {
    return (
      <div
        className="tryon-grade-screen"
        role="dialog"
        aria-modal="true"
        aria-label="Grades saved"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 90,
          background: 'var(--bg, #faf9f6)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--ink, #171717)',
            color: '#fff',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Icon name="check" size={28} />
        </div>
        <div style={{ fontSize: 15, fontWeight: 600 }}>Saved</div>
      </div>
    );
  }

  return (
    <div
      className="tryon-grade-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Grade try-on images"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'var(--bg, #faf9f6)',
        color: 'var(--ink, #171717)',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: '100dvh',
        overflow: 'hidden',
      }}
    >
      {/* Top bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '1px solid var(--line, #e5e5e0)',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label="Close grading"
          style={{
            border: 'none',
            background: 'transparent',
            padding: 6,
            cursor: 'pointer',
            color: 'inherit',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Icon name="x" size={20} />
        </button>

        {/* 4 progress dots */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }} aria-label="Grading progress">
          {candidates.map((c, idx) => {
            const done = isComplete(c);
            const active = idx === activeIndex;
            const isChosen = chosenLabel === c.label;
            return (
              <button
                key={c.label}
                type="button"
                aria-label={`Option ${c.label}`}
                onClick={() => setActiveIndex(idx)}
                style={{
                  width: active ? 12 : 9,
                  height: active ? 12 : 9,
                  borderRadius: '50%',
                  border: active ? '2px solid var(--ink, #171717)' : '1px solid var(--line, #c8c8c2)',
                  background: isChosen
                    ? '#c2415c'
                    : done && !c.failed
                      ? 'var(--ink, #171717)'
                      : c.failed
                        ? '#d4d4ce'
                        : 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                }}
              />
            );
          })}
        </div>

        {/* Spacer to center dots */}
        <div style={{ width: 32 }} />
      </div>

      {/* Main image stage — whole image, zero overlays */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '8px 12px 4px',
        }}
      >
        <div
          style={{
            width: '100%',
            flex: 1,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {current && !current.failed && current.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.imageUrl}
              alt={`Option ${current.label}`}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain',
                borderRadius: 10,
                background: '#f2f1ec',
              }}
            />
          ) : (
            <div
              style={{
                width: '100%',
                maxWidth: 280,
                aspectRatio: '3 / 4',
                borderRadius: 10,
                border: '1px dashed var(--line, #ccc)',
                display: 'grid',
                placeItems: 'center',
                fontSize: 13,
                color: 'var(--muted, #666)',
              }}
            >
              Image failed to generate
            </div>
          )}
        </div>

        {/* Label + Use heart under image */}
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 2px 2px',
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 700, letterSpacing: '0.04em' }}>
            {current?.label}
          </span>
          {current && !current.failed && current.imageUrl && (
            <button
              type="button"
              onClick={() => setChosenLabel(current.label)}
              aria-pressed={chosenLabel === current.label}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                border: chosenLabel === current.label ? '1px solid #c2415c' : '1px solid var(--line, #d4d4ce)',
                background: chosenLabel === current.label ? '#fdf2f4' : '#fff',
                color: chosenLabel === current.label ? '#c2415c' : 'var(--ink, #171717)',
                borderRadius: 999,
                padding: '4px 12px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Icon name="heart" size={14} />
              Use
            </button>
          )}
        </div>
      </div>

      {/* Compact thumbnails A-D */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          gap: 8,
          padding: '2px 12px 6px',
          flexShrink: 0,
        }}
      >
        {candidates.map((c, idx) => (
          <button
            key={c.label}
            type="button"
            onClick={() => setActiveIndex(idx)}
            aria-label={`View ${c.label}`}
            style={{
              width: 40,
              height: 52,
              borderRadius: 6,
              overflow: 'hidden',
              border: idx === activeIndex ? '2px solid var(--ink, #171717)' : '1px solid var(--line, #d4d4ce)',
              background: '#f2f1ec',
              padding: 0,
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--muted, #666)',
            }}
          >
            {!c.failed && c.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={c.imageUrl}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              c.label
            )}
          </button>
        ))}
      </div>

      {/* Grading chips */}
      {current && !current.failed && current.imageUrl && (
        <div
          style={{
            padding: '4px 14px 6px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxWidth: 460,
            width: '100%',
            margin: '0 auto',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 56, fontSize: 12, fontWeight: 600, color: 'var(--muted, #666)' }}>Face</span>
            {MATCH_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => updateDraft(current.label, { face: opt })}
                aria-pressed={draft.face === opt}
                style={chipStyle(draft.face === opt)}
              >
                {opt}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 56, fontSize: 12, fontWeight: 600, color: 'var(--muted, #666)' }}>Clothes</span>
            {MATCH_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => updateDraft(current.label, { clothes: opt })}
                aria-pressed={draft.clothes === opt}
                style={chipStyle(draft.clothes === opt)}
              >
                {opt}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 56, fontSize: 12, fontWeight: 600, color: 'var(--muted, #666)' }}>Overall</span>
            {OVERALL_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => updateDraft(current.label, { overall: n })}
                aria-pressed={draft.overall === n}
                style={chipStyle(draft.overall === n, true)}
              >
                {n}
              </button>
            ))}
          </div>

          <div>
            {noteOpen || draft.note ? (
              <input
                type="text"
                value={draft.note}
                onChange={(e) => updateDraft(current.label, { note: e.target.value })}
                placeholder="Note (optional)"
                maxLength={240}
                style={{
                  width: '100%',
                  fontSize: 12,
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--line, #d4d4ce)',
                  background: '#fff',
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setNoteOpen(true)}
                style={{
                  border: '1px dashed var(--line, #c8c8c2)',
                  background: 'transparent',
                  borderRadius: 8,
                  padding: '4px 10px',
                  fontSize: 12,
                  color: 'var(--muted, #666)',
                  cursor: 'pointer',
                  width: '100%',
                  textAlign: 'left',
                }}
              >
                Add note
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div style={{ padding: '2px 14px', fontSize: 12, color: '#b91c1c', textAlign: 'center' }}>
          {error}
        </div>
      )}

      {/* Save footer */}
      <div
        style={{
          padding: '8px 14px max(12px, env(safe-area-inset-bottom))',
          borderTop: '1px solid var(--line, #e5e5e0)',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSave}
          style={{
            width: '100%',
            maxWidth: 460,
            margin: '0 auto',
            display: 'block',
            padding: '12px 16px',
            borderRadius: 10,
            border: 'none',
            background: canSave ? 'var(--ink, #171717)' : '#d4d4ce',
            color: canSave ? '#fff' : '#666',
            fontSize: 14,
            fontWeight: 600,
            cursor: canSave ? 'pointer' : 'not-allowed',
          }}
        >
          {saving ? 'Saving…' : 'Save grades'}
        </button>
      </div>
    </div>
  );
}

function chipStyle(selected: boolean, compact = false): React.CSSProperties {
  return {
    flex: compact ? 1 : undefined,
    minWidth: compact ? 0 : 62,
    padding: compact ? '6px 0' : '6px 12px',
    borderRadius: 999,
    border: selected ? '1px solid var(--ink, #171717)' : '1px solid var(--line, #d4d4ce)',
    background: selected ? 'var(--ink, #171717)' : '#fff',
    color: selected ? '#fff' : 'var(--ink, #171717)',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    textAlign: 'center',
  };
}
