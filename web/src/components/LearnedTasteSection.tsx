'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from './StylistIcons';
import { FieldMessage, Overlay } from './StylistUI';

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

  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  async function act(id: string, action: 'confirm' | 'reject' | 'make_rule', statement?: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/taste/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(statement ? { action, statement } : { action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Update failed');
      setEditing(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setBusyId(null);
    }
  }

  const label = (line: TasteLineRow) => `${line.direction === '+' ? 'Prefer' : 'Avoid'}: ${line.statement}`;
  const evidence = (line: TasteLineRow) => {
    const e = line.evidence ?? {};
    const parts = [e.keptCount ? `${e.keptCount} kept` : '', e.hiddenCount ? `${e.hiddenCount} hidden` : ''].filter(Boolean);
    return [parts.length ? 'From ' + parts.join(' and ') + ' looks' : 'From what you keep and hide', line.status === 'fading' ? 'fading' : '', line.lowConfidence ? 'not sure yet' : '', line.override === 'confirmed' ? "you said it's right" : ''].filter(Boolean).join(' · ');
  };

  const editLine = editing ? lines.find((l) => l.id === editing.id) : undefined;
  // Each line has labeled Edit and Remove buttons. Remove means "Not true". Edit lets you reword it and make it a rule, or say it's right.
  return (
    <div>
        <p className="secs" style={{ margin: '0 0 4px' }}>From what you keep, hide and write in notes. It fades if your taste changes.</p>
        
        <FieldMessage>{error}</FieldMessage>
        {!loading && !lines.some((l) => l.override !== 'rejected') && (
          <p className="secs">Nothing learned yet. Keep or hide outfits with a reason or a note, and what the app learns shows up here.</p>
        )}
        {lines.filter((l) => l.override !== 'rejected').map((line) => (
          <div key={line.id} className="orw">
            <div><b>{label(line)}</b><small>{evidence(line)}</small></div>
            <span className="ras">
              <button type="button" className="ra" disabled={busyId === line.id} aria-label={'Edit ' + label(line)} onClick={() => setEditing({ id: line.id, text: label(line) })}><Icon name="pen" size={17} /><small>Edit</small></button>
              <button type="button" className="ra" disabled={busyId === line.id} aria-label={'Remove ' + label(line)} onClick={() => void act(line.id, 'reject')}><Icon name="x" size={17} /><small>Remove</small></button>
            </span>
          </div>
        ))}
        {/* Dec 27 clean pass: editing opens a full page, like every other typing step, instead of a box in the list. */}
        {editLine && editing && <Overlay full title="Edit what I learned" onClose={() => setEditing(null)} footer={<>
          <button type="button" className="btn ghost" disabled={busyId === editLine.id || editLine.override === 'confirmed'} onClick={() => void act(editLine.id, 'confirm')}>{editLine.override === 'confirmed' ? 'Marked right' : "That's right"}</button>
          <button type="button" className="btn" disabled={busyId === editLine.id || !editing.text.trim()} onClick={() => void act(editLine.id, 'make_rule', editing.text.trim())}>Make it a rule</button>
        </>}>
          <p className="secs" style={{ margin: '0 0 12px' }}>{evidence(editLine)}. Put it in your words to make it a rule the stylist always follows.</p>
          <label className="fld"><small>In your words</small><textarea rows={3} autoFocus value={editing.text} maxLength={300} onChange={(e) => setEditing({ id: editLine.id, text: e.target.value })} /></label>
          <FieldMessage>{error}</FieldMessage>
        </Overlay>}
    </div>
  );
}
