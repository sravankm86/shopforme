'use client';

// REMOVE WITH TRYON_BLIND_GRADING
import { useEffect, useRef, useState } from 'react';
import { Icon } from './StylistIcons';
import { Chip, FieldMessage, SafeImage } from './StylistUI';
import { sortedTryonCandidates } from './format';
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
  onSaved: (published:boolean) => Promise<void> | void;
}) {
  const candidates = sortedTryonCandidates(gradingSet.candidates);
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
  const [chosen, setChosen] = useState<Partial<Record<'Base'|'Warm'|'Legacy',ClientGradingCandidate['label']>>>({});
  const group=(c:ClientGradingCandidate)=>c.layer??'Legacy';
  const selected=(c:ClientGradingCandidate)=>chosen[group(c)]===c.label;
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
  const groups=[...new Set(gradable.map(group))];
  const missing=groups.filter(g=>!chosen[g]);
  const completedCount=gradable.filter(isComplete).length;
  const canSave=allGraded&&!missing.length&&!saving;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const grades = gradable.map((c) => {
        const d = drafts[c.label] ?? emptyDraft();
        return {
          label: c.label,
          face: c.failed ? null : d.face,
          clothes: c.failed ? null : d.clothes,
          overall: c.failed ? null : d.overall,
          note: d.note.trim(),
          chosen: selected(c),
        };
      });
      const res = await fetch(`/api/tryon-grading/${encodeURIComponent(gradingSet.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grades }),
      });
      const json = (await res.json().catch(()=>({}))) as { error?: string; published?:boolean };
      if (!res.ok) throw new Error(json.error || 'Could not save grades');
      setSavedDone(true);
      await onSaved(json.published===true);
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
          background: 'var(--paper)',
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
            background: 'var(--ink)',
            color: 'var(--paper)',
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
        background: 'var(--paper)',
        color: 'var(--ink)',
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
          padding: 'max(10px, env(safe-area-inset-top)) 14px 10px',
          borderBottom: '1px solid var(--line)',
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
            const isChosen = selected(c);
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
                  border: active ? '2px solid var(--ink)' : '1px solid var(--mute)',
                  background: isChosen
                    ? 'var(--acc)'
                    : done && !c.failed
                      ? 'var(--ink)'
                      : c.failed
                        ? 'var(--surf2)'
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
            <SafeImage
              src={current.imageUrl}
              priority="high"
              alt={`Option ${current.label}`}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain',
                borderRadius: 10,
                background: 'var(--photo)',
              }}
            />
          ) : (
            <div
              style={{
                width: '100%',
                maxWidth: 280,
                aspectRatio: '3 / 4',
                borderRadius: 10,
                border: '1px dashed var(--line)',
                display: 'grid',
                placeItems: 'center',
                fontSize: 13,
                color: 'var(--mute)',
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
            {current?.label}{current?.layer?' · '+current.layer+' layer':''}
          </span>
          {current && !current.failed && current.imageUrl && (
            <Chip on={selected(current)} onClick={() => setChosen(prev=>({...prev,[group(current)]:current.label}))}>
              <span className={selected(current) ? 'grade-chosen-heart' : undefined}>
                <Icon name="heart" size={16} filled={selected(current)} />
              </span>
              Use
            </Chip>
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
              border: idx === activeIndex ? '2px solid var(--ink)' : '1px solid var(--line)',
              background: 'var(--photo)',
              padding: 0,
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--mute)',
            }}
          >
            {!c.failed && c.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <SafeImage
                src={c.imageUrl}
                priority="low" lazy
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
          <div className="grade-row">
            <span className="grade-label">Face</span>
            {MATCH_OPTIONS.map((opt) => (
              <Chip key={opt} on={draft.face === opt} onClick={() => updateDraft(current.label, { face: opt })}>
                {opt}
              </Chip>
            ))}
          </div>

          <div className="grade-row">
            <span className="grade-label">Clothes</span>
            {MATCH_OPTIONS.map((opt) => (
              <Chip key={opt} on={draft.clothes === opt} onClick={() => updateDraft(current.label, { clothes: opt })}>
                {opt}
              </Chip>
            ))}
          </div>

          <div className="grade-row">
            <span className="grade-label">Overall</span>
            {OVERALL_OPTIONS.map((n) => (
              <Chip key={n} on={draft.overall === n} onClick={() => updateDraft(current.label, { overall: n })}>
                {n}
              </Chip>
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
                aria-label="Grading note"
                className="inp grade-note"
              />
            ) : (
              <button
                type="button"
                onClick={() => setNoteOpen(true)}
                className="inp grade-note grade-add-note"
              >
                Add note
              </button>
            )}
          </div>
        </div>
      )}

      {error && <div className="grade-feedback"><FieldMessage>{error}</FieldMessage></div>}

      {/* Save footer */}
      <div
        style={{
          padding: '8px 14px max(12px, env(safe-area-inset-bottom))',
          borderTop: '1px solid var(--line)',
          flexShrink: 0,
        }}
      >
        {!canSave&&!saving&&<p style={{textAlign:'center',fontSize:12,color:'var(--mute)',margin:'0 0 6px'}} aria-live="polite">{!allGraded?`Grade all images (${completedCount}/${gradable.length})`:missing.includes('Legacy')?'Tap Use on your preferred image.':`Tap Use on a ${missing.map(g=>g.toLowerCase()).join(' and ')}-layer image.`}</p>}
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSave}
          className="btn grade-save"
        >
          {saving ? 'Saving…' : 'Save grades'}
        </button>
      </div>
    </div>
  );
}

