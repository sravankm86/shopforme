'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Field } from './ItemDetailsEditor';
import { manualOutfitPieceIssue, manualOutfitPieceWarnings } from '../lib/manual-outfit-validation';
import { runDelayed, statusLabel, canCancelQueuedRun, visibleSheetBounds } from './ui-model';
import {
  BagIcon,
  CloseIcon,
  LockIcon,
  PlusIcon,
  ScenarioIcon,
  SearchIcon,
  SnowflakeIcon,
  SunIcon,
  ThumbsDownIcon,
} from './Icons';
import {
  categoryGlyph,
  estimateGeminiCostUsd,
  scenarioGlyph,
  shortPieceLabel,
  uploadMediaFile,
} from './format';
import {
  GARMENT_CATEGORIES,
  GARMENT_LAYERS,
  REJECTION_REASONS,
  type ActivityRecord,
  type GarmentCategory,
  type GarmentLayer,
  type ItemRecord,
  type OutfitEdge,
  type OutfitRecord,
  type RejectionReason,
  type ScenarioRecord,
  type WeatherMode,
} from './types';

export function SheetShell({
  title,
  onClose,
  children,
  footer,
  fullScreenMobile = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  fullScreenMobile?: boolean;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  // iOS Safari keeps the layout viewport tall while its keyboard reduces the visual viewport.
  useEffect(() => {
    const viewport = window.visualViewport;
    function sync() {
      const el = overlay.current;
      if (!el) return;
      const bounds = visibleSheetBounds(viewport, window.innerWidth, window.innerHeight);
      Object.assign(el.style, { top: bounds.top + "px", left: bounds.left + "px", width: bounds.width + "px", height: bounds.height + "px" });
    }
    sync();
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => { viewport?.removeEventListener("resize", sync); viewport?.removeEventListener("scroll", sync); window.removeEventListener("resize", sync); };
  }, []);
  useEffect(() => { content.current?.scrollTo({ top: 0 }); }, [title]);
  const latestClose=useRef(onClose);
  latestClose.current=onClose;
  useEffect(()=>{
    const previous=document.body.style.overflow;
    const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    document.body.style.overflow='hidden';
    const dialog=overlay.current?.querySelector<HTMLElement>('[role="dialog"]');
    const focusable=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getClientRects().length>0);
    focusable()[0]?.focus({preventScroll:true});
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();latestClose.current();return;}
      if(event.key==='Tab'){
        const nodes=focusable();if(!nodes.length)return;
        const first=nodes[0],last=nodes[nodes.length-1];
        if(event.shiftKey&&(document.activeElement===first||!dialog?.contains(document.activeElement))){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&(document.activeElement===last||!dialog?.contains(document.activeElement))){event.preventDefault();first.focus();}
      }
    };
    window.addEventListener('keydown',key);
    return()=>{document.body.style.overflow=previous;window.removeEventListener('keydown',key);if(opener?.isConnected)opener.focus({preventScroll:true});};
  },[]);
  if(typeof document==='undefined')return null;
  return createPortal(
    <div
      ref={overlay}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`sheet-panel flex w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[var(--bg)] shadow-2xl sm:rounded-3xl dark:bg-[#161618] ${fullScreenMobile ? "sheet-full-mobile" : ""}`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-3.5 dark:border-[var(--border)]">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-full text-lg opacity-70 hover:bg-black/5 dark:hover:bg-white/10"
          >
            ✕
          </button>
        </div>
        <div ref={content} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 ${footer ? "" : "safe-pb"}`}>{children}</div>
        {footer && <div className="sheet-footer shrink-0 border-t border-[var(--border)] px-5 pt-3 safe-pb">{footer}</div>}
      </div>
    </div>, document.body
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 1. Shared 6-Reason Rejection Sheet (Outfits, Watchlist, Wardrobe Out of style)
// ───────────────────────────────────────────────────────────────────────────
export function RejectionSheet({
  title,
  initialReasons = [],
  initialNote = '',
  onClose,
  onConfirm,
}: {
  title: string;
  initialReasons?: RejectionReason[];
  initialNote?: string;
  onClose: () => void;
  onConfirm: (reasons: RejectionReason[], note: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<RejectionReason[]>(initialReasons);
  const [note, setNote] = useState(initialNote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(reason: RejectionReason) {
    setSelected((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason],
    );
  }

  async function handleSubmit() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(selected, note.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rejection');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetShell title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-[var(--muted)] dark:text-[var(--muted)]">
          Select at least one reason. Notes are optional.
        </p>
        <div className="grid grid-cols-3 gap-2">
          {REJECTION_REASONS.map((r) => {
            const active = selected.includes(r);
            return (
              <button
                key={r}
                type="button"
                aria-pressed={active}
                onClick={() => toggle(r)}
                className={`h-11 rounded-xl border text-xs font-semibold transition ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-white dark:border-white dark:bg-white dark:text-[var(--bg)]'
                    : 'border-[var(--border)] bg-white dark:border-[var(--line-strong)] dark:bg-[var(--surface)]'
                }`}
              >
                {r}
              </button>
            );
          })}
        </div>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Optional note (e.g. sleeves felt boxy, clash with navy trousers)..."
          className="w-full rounded-2xl border border-[var(--border)] bg-white p-3 text-sm outline-none focus:border-[var(--ink)] dark:border-[var(--line-strong)] dark:bg-[var(--surface)] dark:focus:border-white"
        />
        {error && <p className="text-xs font-medium text-red-600">{error}</p>}
        <button
          type="button"
          disabled={busy || selected.length === 0}
          onClick={handleSubmit}
          className="h-12 w-full rounded-2xl bg-red-600 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-50"
        >
          {busy ? 'Saving...' : 'Confirm Reject'}
        </button>
      </div>
    </SheetShell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 2. Filter Sheet (Separate Occasion + Weather + Look Status, optional Clear)
// ───────────────────────────────────────────────────────────────────────────
export type OutfitStatusFilter = 'live' | 'locked' | 'tentative' | 'rejected' | 'all';

export function FilterSheet({
  scenarios,
  scenario,
  weather,
  status,
  onChangeScenario,
  onChangeWeather,
  onChangeStatus,
  onClearAll,
  onClose,
}: {
  scenarios: ScenarioRecord[];
  scenario: string;
  weather: 'All' | 'Hot' | 'Cold';
  status: OutfitStatusFilter;
  onChangeScenario: (id: string) => void;
  onChangeWeather: (w: 'All' | 'Hot' | 'Cold') => void;
  onChangeStatus: (s: OutfitStatusFilter) => void;
  onClearAll: () => void;
  onClose: () => void;
}) {
  const hasAny = scenario !== 'all' || weather !== 'All' || status !== 'live';

  return (
    <SheetShell title="Filters" onClose={onClose}>
      <div className="space-y-5">
        {/* Occasion (Scenario) */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Occasion
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onChangeScenario('all')}
              className={`h-9 rounded-full px-3.5 text-[12px] font-semibold transition ${
                scenario === 'all'
                  ? 'bg-[var(--ink)] text-[var(--bg)]'
                  : 'border border-[var(--line-strong)] text-[var(--muted)]'
              }`}
            >
              All
            </button>
            {scenarios.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onChangeScenario(sc.id)}
                className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition ${
                  scenario === sc.id
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'border border-[var(--line-strong)] text-[var(--muted)]'
                }`}
              >
                <ScenarioIcon name={sc.name} slug={sc.slug} size={13} />
                <span>{sc.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Weather Mode (separate property) */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Weather
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(['All', 'Hot', 'Cold'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onChangeWeather(w)}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold transition ${
                  weather === w
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'border border-[var(--line-strong)] text-[var(--muted)]'
                }`}
              >
                {w === 'Hot' && <SunIcon size={14} />}
                {w === 'Cold' && <SnowflakeIcon size={14} />}
                <span>{w}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Status */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Status
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'All', null],
                ['live', 'Active', null],
                ['locked', 'Locked', LockIcon],
                ['rejected', 'Rejected', ThumbsDownIcon],
              ] as const
            ).map(([val, label, Icon]) => (
              <button
                key={val}
                type="button"
                onClick={() => onChangeStatus(val)}
                className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition ${
                  status === val
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'border border-[var(--line-strong)] text-[var(--muted)]'
                }`}
              >
                {Icon && <Icon size={13} />}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          {hasAny && (
            <button
              type="button"
              onClick={onClearAll}
              className="h-11 rounded-xl border border-[var(--line-strong)] px-4 text-[13px] font-semibold text-[var(--muted)]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-xl bg-[var(--ink)] text-[13px] font-semibold text-[var(--bg)]"
          >
            Done
          </button>
        </div>
      </div>
    </SheetShell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 3. Create / Edit Outfit Sheet (Layer-grouped visual editor + Add picker)
// ───────────────────────────────────────────────────────────────────────────
export function OutfitEditorSheet({
  userId,
  scenarios,
  items,
  existing,
  onClose,
  onSaved,
}: {
  userId: string;
  scenarios: ScenarioRecord[];
  items: ItemRecord[];
  existing?: OutfitRecord | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const activeScenarios = scenarios.filter((s) => s.isActive);
  const initialScenario = activeScenarios.find((s) => s.id === existing?.scenarioId) ?? activeScenarios[0] ?? scenarios[0];
  const [scenarioId, setScenarioId] = useState(
    existing?.scenarioId || activeScenarios[0]?.id || scenarios[0]?.id || '',
  );
  const [outfitWeather, setOutfitWeather] = useState<'All' | 'Hot' | 'Cold'>(
    initialScenario?.weatherBand === 'Hot' || initialScenario?.weatherBand === 'Cold'
      ? initialScenario.weatherBand
      : 'All',
  );
  const [outfitName,setOutfitName]=useState(existing?.name??'');
  const [edges, setEdges] = useState<OutfitEdge[]>(existing?.items || []);
  const [addingRole, setAddingRole] = useState<'base' | 'warm' | null>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemById = new Map(items.map((i) => [i.id, i]));
  const selectedIds = new Set(edges.map((e) => e.itemId));

  const baseItems = edges
    .filter((e) => e.role === 'base')
    .map((e) => itemById.get(e.itemId))
    .filter((i): i is ItemRecord => Boolean(i));

  const warmItems = edges
    .filter((e) => e.role === 'warm')
    .map((e) => itemById.get(e.itemId))
    .filter((i): i is ItemRecord => Boolean(i));

  const ownedEligible = items.filter(
    (i) => i.stage === 'owned' && !i.isRejected && i.status === 'Kept' && !selectedIds.has(i.id),
  );

  const chosenScenario=activeScenarios.find(s=>s.id===scenarioId);
  const pieceIssues=edges.map(e=>({edge:e,issue:manualOutfitPieceIssue(itemById.get(e.itemId),chosenScenario,e.role)})).filter(e=>e.issue);
  const issueById=new Map(pieceIssues.map(({edge,issue})=>[edge.itemId,issue]));
  const warningsById=new Map(
    edges.map(e=>[e.itemId,manualOutfitPieceWarnings(itemById.get(e.itemId),chosenScenario,outfitWeather)]),
  );
  const totalWarnings=[...warningsById.values()].reduce((acc,arr)=>acc+arr.length,0);
  const pickerItems = ownedEligible.filter((i) => {
    // Allow user to pick ANY owned/confirmed piece in the matching layer; show warnings for weather/occasion mismatches.
    if(!addingRole || manualOutfitPieceIssue(i,chosenScenario,addingRole))return false;
    if (catFilter !== 'All' && i.category !== catFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${i.brandName} ${i.name} ${i.shortName} ${i.category} ${i.color}`.toLowerCase().includes(q);
  });

  const availableCats = [
    'All',
    ...Array.from(
      new Set(
        ownedEligible
          .filter((i) => (addingRole === 'warm' ? i.layer === 'Warm' : i.layer !== 'Warm'))
          .map((i) => i.category),
      ),
    ),
  ];

  function removeItem(itemId: string) {
    setError(null);
    setEdges((prev) => prev.filter((e) => e.itemId !== itemId));
  }

  function addItem(item: ItemRecord, role: 'base' | 'warm') {
    setError(null);
    setEdges((prev) => {
      if (prev.some((e) => e.itemId === item.id)) return prev;
      return [...prev, { itemId: item.id, role }];
    });
  }

  function renderThumb(it: ItemRecord) {
    const thumb = it.media.find((m) => m.isPrimary) ?? it.media[0];
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--surface)] p-1">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/media/${thumb.id}`}
            alt={shortPieceLabel(it)}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-[10px] font-medium text-[var(--muted)]">{it.category.slice(0, 4)}</span>
        )}
      </div>
    );
  }

  function renderLayerSection(role: 'base' | 'warm', label: string, list: ItemRecord[]) {
    return (
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {label}
            </h3>
            <span className="tabular-nums text-[12px] text-[var(--muted)]">{list.length}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCatFilter('All');
              setAddingRole(role);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--line-strong)] px-3 text-[12px] font-semibold text-[var(--fg)] transition hover:bg-[var(--surface)] active:scale-95"
          >
            <PlusIcon size={13} />
            <span>Add</span>
          </button>
        </div>

        {list.length === 0 ? (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCatFilter('All');
              setAddingRole(role);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--line-strong)] py-4 text-[12px] font-medium text-[var(--muted)] hover:bg-[var(--surface)]"
          >
            <PlusIcon size={14} />
            <span>Add {label.toLowerCase()} item</span>
          </button>
        ) : (
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)]">
            {list.map((it) => (
              <div key={it.id} className="flex items-center gap-3 p-2.5">
                {renderThumb(it)}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold leading-snug">
                    {shortPieceLabel(it)}
                  </p>
                  <div className="flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
                    <span className="truncate">
                      {[it.brandName, it.color, it.category].filter(Boolean).join(' · ')}
                    </span>
                    {it.weatherMode === 'Hot' && <SunIcon size={12} className="shrink-0" />}
                    {it.weatherMode === 'Cold' && <SnowflakeIcon size={12} className="shrink-0" />}
                  </div>
                  {issueById.get(it.id)&&<p className="mt-1 text-xs text-[var(--caution)]">{issueById.get(it.id)}</p>}
                  {(warningsById.get(it.id)??[]).map((w)=>(
                    <p key={w} className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">⚠ {w}</p>
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${shortPieceLabel(it)}`}
                  title="Remove"
                  onClick={() => removeItem(it.id)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--caution-soft)] hover:text-[var(--caution)] active:scale-95"
                >
                  <CloseIcon size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  async function handleSave() {
    if (!chosenScenario) {
      setError('Pick an active occasion');
      return;
    }
    if (!edges.length) {
      setError('Add at least one item');
      return;
    }
    if(pieceIssues.length){setError('Resolve the highlighted piece'+(pieceIssues.length===1?'':'s')+' before saving.');return;}
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(existing ? `/api/outfits/${existing.id}` : '/api/outfits', {
        method: existing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          existing
            ? { scenarioId, name: outfitName.trim(), items: edges }
            : { userId, scenarioId, name: outfitName.trim(), items: edges },
        ),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save');
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  const sheetTitle = addingRole
    ? `Add to ${addingRole === 'warm' ? 'Warm' : 'Base'}`
    : existing
      ? `Edit #${existing.outfitNumber}`
      : 'New Outfit';

  return (
    <SheetShell title={sheetTitle} fullScreenMobile onClose={addingRole ? () => setAddingRole(null) : onClose} footer={
      addingRole ? (
        <button type="button" onClick={() => setAddingRole(null)} className="h-11 w-full rounded-xl bg-[var(--ink)] text-[13px] font-semibold text-[var(--bg)]">Done</button>
      ) : (
        <div className="space-y-2">
          {totalWarnings > 0 && !error && (
            <p role="status" className="text-[12px] font-medium text-amber-600 dark:text-amber-400">
              ⚠ {totalWarnings} weather/occasion {totalWarnings === 1 ? 'mismatch' : 'mismatches'} — you can still save.
            </p>
          )}
          {error && <p role="alert" className="text-[12px] font-medium text-[var(--caution)]">{error}</p>}
          <button type="button" disabled={busy} onClick={handleSave} className="h-12 w-full rounded-xl bg-[var(--accent)] text-[14px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50">{busy ? 'Saving…' : existing ? 'Save' : 'Create'}</button>
        </div>
      )
    }>
      {addingRole ? (
        <div className="space-y-3.5">
          <div className="relative">
            <SearchIcon
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pieces"
              aria-label="Search pieces"
              className="h-11 w-full rounded-full border border-[var(--line-strong)] bg-transparent pl-10 pr-4 text-base outline-none focus:border-[var(--ink)]"
            />
          </div>

          {availableCats.length > 2 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {availableCats.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCatFilter(c)}
                  className={`h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold transition ${
                    catFilter === c
                      ? 'bg-[var(--ink)] text-[var(--bg)]'
                      : 'border border-[var(--line-strong)] text-[var(--muted)]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {pickerItems.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[var(--muted)]">No matching items</p>
          ) : (
            <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)]">
              {pickerItems.map((it) => {
                const warnings = manualOutfitPieceWarnings(it, chosenScenario, outfitWeather);
                return (
                <div key={it.id} className="flex items-center gap-3 p-2.5">
                  {renderThumb(it)}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold leading-snug">
                      {shortPieceLabel(it)}
                    </p>
                    <div className="flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
                      <span className="truncate">
                        {[it.brandName, it.color, it.category].filter(Boolean).join(' · ')}
                      </span>
                      {it.weatherMode === 'Hot' && <SunIcon size={12} className="shrink-0" />}
                      {it.weatherMode === 'Cold' && <SnowflakeIcon size={12} className="shrink-0" />}
                    </div>
                    {warnings.map((w) => (
                      <p key={w} className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        ⚠ {w}
                      </p>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-label={`Add ${shortPieceLabel(it)}`}
                    onClick={() => addItem(it, addingRole)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--bg)] transition active:scale-95"
                  >
                    <PlusIcon size={16} />
                  </button>
                </div>
                );
              })}
            </div>
          )}


        </div>
      ) : (
        <div className="space-y-5">
          {/* Occasion */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Occasion
            </p>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {activeScenarios.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setError(null);
                    setScenarioId(s.id);
                    setOutfitWeather(s.weatherBand === 'Hot' || s.weatherBand === 'Cold' ? s.weatherBand : 'All');
                  }}
                  aria-pressed={scenarioId===s.id}
                  className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition ${
                    scenarioId === s.id
                      ? 'bg-[var(--ink)] text-[var(--bg)]'
                      : 'border border-[var(--line-strong)] text-[var(--muted)]'
                  }`}
                >
                  <ScenarioIcon name={s.name} slug={s.slug} size={13} />
                  <span>{s.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Weather mode (separate from occasion) */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Weather mode
            </p>
            <div className="flex gap-1.5">
              {(['All', 'Hot', 'Cold'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOutfitWeather(mode)}
                  aria-pressed={outfitWeather === mode}
                  className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition ${
                    outfitWeather === mode
                      ? 'bg-[var(--ink)] text-[var(--bg)]'
                      : 'border border-[var(--line-strong)] text-[var(--muted)]'
                  }`}
                >
                  {mode === 'Hot' && <SunIcon size={13} />}
                  {mode === 'Cold' && <SnowflakeIcon size={13} />}
                  <span>{mode}</span>
                </button>
              ))}
            </div>
          </div>

          <Field label="Outfit name (optional)"><input value={outfitName} onChange={e=>setOutfitName(e.target.value)} maxLength={120}/></Field>
          {/* Current layers */}
          {renderLayerSection('base', 'Base', baseItems)}
          {renderLayerSection('warm', 'Warm', warmItems)}
          {pieceIssues.filter(({edge})=>!itemById.has(edge.itemId)).map(({edge,issue})=><div key={edge.itemId} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] p-3"><p className="text-xs text-[var(--caution)]">{issue}</p><button type="button" className="ui-button" onClick={()=>removeItem(edge.itemId)}>Remove unavailable piece</button></div>)}


        </div>
      )}
    </SheetShell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 4. Add Item Sheet (✨ Easy Add AI Tab + Manual Entry w/ R2 Photo Upload)
// ───────────────────────────────────────────────────────────────────────────
export function AddItemSheet({
  userId,
  defaultStage = 'watchlist',
  scenarios,
  onClose,
  onSaved,
}: {
  userId: string;
  defaultStage?: 'owned' | 'watchlist';
  scenarios: ScenarioRecord[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'easy' | 'manual'>('easy');
  const [stage, setStage] = useState<'owned' | 'watchlist'>(defaultStage);
  const [rawInput, setRawInput] = useState('');
  const [brandName, setBrandName] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<GarmentCategory>('Shirts');
  const [layer, setLayer] = useState<GarmentLayer>('Base');
  const [color, setColor] = useState('');
  const [sizeLabel, setSizeLabel] = useState('');
  const [weatherMode, setWeatherMode] = useState<WeatherMode>('All');
  const [priceText, setPriceText] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [selectedScenarios, setSelectedScenarios] = useState<string[]>([]);
  const [createdItemId,setCreatedItemId]=useState<string|null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeScenarios = scenarios.filter((s) => s.isActive);

  async function handleEasyAdd() {
    if (!rawInput.trim()) {
      setError('Paste a product link or short description.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/agents/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          job: 'easy_intake',
          rawInput: rawInput.trim(),
          stage,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not queue Easy Add');
      setMessage('Item queued. Track it in Activity; it will appear when processing finishes.');
      await onSaved();
      setTimeout(onClose, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Easy Add failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleManualAdd() {
    if (!name.trim()) {
      setError('Enter an item name.');
      return;
    }
    if(priceText.trim()&&(!Number.isFinite(Number(priceText))||Number(priceText)<0)){setError('Enter a valid non-negative price.');return;}
    if(productUrl.trim()&&!/^https?:[/][/]/i.test(productUrl)){setError('Enter a URL starting with https://');return;}
    setBusy(true);
    setError(null);
    try {
      const parsedPrice = priceText.trim() ? Math.round(Number(priceText) * 100) : null;
      let savedId=createdItemId;
      if(!savedId){
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          stage,
          brandName,
          name,
          category,
          layer,
          color,
          sizeLabel,
          weatherMode,
          priceCents: Number.isFinite(parsedPrice) ? parsedPrice : null,
          productUrl: productUrl.trim() || null,
          scenarioIds: selectedScenarios,
        }),
      });
      const json = (await res.json()) as { item?: { id: string }; error?: string };
      if (!res.ok || !json.item) throw new Error(json.error || 'Could not add item');

      savedId=json.item.id;setCreatedItemId(savedId);
      }
      if (photoFile) {
        await uploadMediaFile(photoFile, 'item', savedId, userId, true);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item');
      await onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetShell title="Add to Wardrobe or Watchlist" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--surface-hover)] p-1 dark:bg-[var(--border)]">
          <button
            type="button"
            onClick={() => setMode('easy')}
            className={`h-10 rounded-xl text-xs font-semibold transition ${
              mode === 'easy'
                ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
                : 'opacity-70'
            }`}
          >
            ✨ Easy Add (Link / Note)
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`h-10 rounded-xl text-xs font-semibold transition ${
              mode === 'manual'
                ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
                : 'opacity-70'
            }`}
          >
            Manual + Photo
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['watchlist', 'owned'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStage(st)} aria-pressed={stage===st}
              className={`h-10 rounded-xl border text-xs font-semibold ${
                stage === st
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-white dark:border-white dark:bg-white dark:text-[var(--bg)]'
                  : 'border-[var(--border)] bg-white dark:border-[var(--line-strong)] dark:bg-[var(--surface)]'
              }`}
            >
              {st === 'watchlist' ? '🛍️ Shopping Watchlist' : '👕 Owned Wardrobe'}
            </button>
          ))}
        </div>

        {mode === 'easy' ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--muted)] dark:text-[var(--muted)]">
              Paste a product link or describe the piece. We’ll fill in the details for you to review.
            </p>
            <textarea
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              rows={4}
              placeholder="https://... or 'Uniqlo navy linen relaxed shirt size M $49.90'"
              className="w-full rounded-2xl border border-[var(--border)] bg-white p-3 text-sm outline-none dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
            {message && <p className="text-xs font-medium text-emerald-600">{message}</p>}
            {error && <p className="text-xs font-medium text-red-600">{error}</p>}
            <button
              type="button"
              disabled={busy}
              onClick={handleEasyAdd}
              className="h-12 w-full rounded-2xl bg-[var(--ink)] text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[var(--bg)]"
            >
              {busy ? 'Dispatching...' : '✨ Add with AI'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Brand"><input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Brand (e.g. Zara)"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              /></Field>
              <Field label="Item name *"><input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Item name *"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              /></Field>
              <Field label="Category"><select
                value={category}
                onChange={(e) => {const c=e.target.value as GarmentCategory;setCategory(c);if(c==='Shoes')setLayer('Shoes');else if(layer==='Shoes')setLayer('Base')}}
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                {GARMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select></Field>
              <Field label="Layer"><select
                value={layer}
                onChange={(e) => setLayer(e.target.value as GarmentLayer)}
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                {GARMENT_LAYERS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select></Field>
              <Field label="Color"><input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Color"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              /></Field>
              <Field label="Size"><input
                value={sizeLabel}
                onChange={(e) => setSizeLabel(e.target.value)}
                placeholder="Size"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              /></Field>
              <Field label="Weather"><select
                value={weatherMode}
                onChange={(e) => setWeatherMode(e.target.value as WeatherMode)}
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                <option value="All">All Weather</option>
                <option value="Hot">Hot Only</option>
                <option value="Cold">Cold Only</option>
              </select></Field>
              <Field label="Price"><input
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                type="number"
                step="0.01"
                placeholder="Price ($)"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              /></Field>
            </div>

            <Field label="Product URL"><input
              value={productUrl}
              onChange={(e) => setProductUrl(e.target.value)}
              placeholder="Product URL (optional)"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            /></Field>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-[#D6D3CD] bg-white px-3.5 py-3 text-xs font-medium dark:border-[var(--line-strong)] dark:bg-[var(--surface)]">
              <span>{photoFile ? `📷 ${photoFile.name}` : 'Upload photo from camera or library'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              />
            </label>

            {activeScenarios.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Occasions</p>
                <div className="flex flex-wrap gap-1.5">
                  {activeScenarios.map((sc) => {
                    const on = selectedScenarios.includes(sc.id);
                    return (
                      <button
                        key={sc.id}
                        type="button" aria-pressed={on}
                        onClick={() =>
                          setSelectedScenarios((prev) =>
                            on ? prev.filter((id) => id !== sc.id) : [...prev, sc.id],
                          )
                        }
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          on
                            ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                            : 'border border-[var(--border)] bg-white dark:border-[var(--line-strong)] dark:bg-[var(--surface)]'
                        }`}
                      >
                        {scenarioGlyph(sc)} {sc.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
            {createdItemId&&<div className="space-y-2"><p className="text-xs">The item is saved. Retry the photo, or add it later from Details.</p><button type="button" className="ui-button" onClick={onClose}>Finish without photo</button></div>}

            <button
              type="button"
              disabled={busy}
              onClick={handleManualAdd}
              className="h-12 w-full rounded-2xl bg-[var(--ink)] text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[var(--bg)]"
            >
              {busy ? 'Saving...' : createdItemId?'Retry photo upload':'Save Item'}
            </button>
          </div>
        )}
      </div>
    </SheetShell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 5. Inbox (Open Questions) & Managed Agents / COGS Sheet
// ───────────────────────────────────────────────────────────────────────────
export function InboxAgentsSheet({
  userId,
  questions,
  agentRuns,
  initialTab,
  onClose,
  onRefresh,
  onTriggerAgent,
}: {
  userId: string;
  questions: ActivityRecord[];
  agentRuns: ActivityRecord[];
  initialTab?: 'questions' | 'agents';
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onTriggerAgent: (job: 'build_outfits' | 'discover_shopping' | 'check_connection') => Promise<void>;
}) {
  const openQuestions = questions.filter((q) => q.status === 'open');
  const [tab, setTab] = useState<'questions' | 'agents'>(
    initialTab ?? (openQuestions.length > 0 ? 'questions' : 'agents'),
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function respondQuestion(id: string, status: 'answered' | 'dismissed') {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/questions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, answerText: drafts[id] || '' }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update question');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyId(null);
    }
  }

  async function runJob(job: 'build_outfits' | 'discover_shopping' | 'check_connection') {
    setBusyId(job);
    setError(null);
    try {
      await onTriggerAgent(job);
      setTab('agents');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not trigger agent');
    } finally {
      setBusyId(null);
    }
  }

  async function cancelQueuedRun(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/agents/${id}/cancel`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ userId }) });
      const json = await res.json() as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not cancel queued task');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel task');
      await onRefresh();
    } finally { setBusyId(null); }
  }

  const [retryConfirmId,setRetryConfirmId]=useState<string|null>(null);
  async function retryRun(run: ActivityRecord) {
    setRetryConfirmId(null);
    setBusyId(run.id);setError(null);
    try {
      const res=await fetch('/api/agents/trigger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,job:run.jobName,retryRunId:run.id})});
      const json=await res.json();if(!res.ok)throw new Error(json.error||'Could not retry task');
      await onRefresh();
    }catch(err){setError(err instanceof Error?err.message:'Could not retry task');await onRefresh();}
    finally{setBusyId(null);}
  }

  const totalInput = agentRuns.reduce((s, r) => s + (r.inputTokens || 0), 0);
  const totalOutput = agentRuns.reduce((s, r) => s + (r.outputTokens || 0), 0);

  return (
    <SheetShell title="Inbox & Activity" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--surface-hover)] p-1 dark:bg-[var(--border)]">
          <button
            type="button"
            onClick={() => setTab('questions')}
            className={`h-10 rounded-xl text-xs font-semibold ${
              tab === 'questions'
                ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
                : 'opacity-70'
            }`}
          >
            Questions ({openQuestions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('agents')}
            className={`h-10 rounded-xl text-xs font-semibold ${
              tab === 'agents'
                ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
                : 'opacity-70'
            }`}
          >
            Activity ({agentRuns.length})
          </button>
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        {tab === 'questions' ? (
          <div className="space-y-3">
            {openQuestions.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border)] bg-white p-6 text-center text-xs opacity-70 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                All caught up — no open questions for this wardrobe.
              </div>
            ) : (
              openQuestions.map((q) => (
                <div
                  key={q.id}
                  className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-white p-3.5 dark:border-[var(--border)] dark:bg-[var(--surface)]"
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold leading-snug">{q.title || 'Clarification needed'}</h3>
                    {q.body && (
                      <p className="text-xs leading-relaxed text-[var(--muted)] dark:text-[var(--muted)]">
                        {q.body}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={drafts[q.id] ?? ''}
                      onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))}
                      placeholder="Type your answer..."
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs outline-none dark:border-[var(--line-strong)] dark:bg-[#161618]"
                    />
                    <button
                      type="button"
                      disabled={busyId !== null || !drafts[q.id]?.trim()}
                      onClick={() => respondQuestion(q.id, 'answered')}
                      className="h-10 shrink-0 rounded-xl bg-[var(--ink)] px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-[var(--bg)]"
                    >
                      Answer
                    </button>
                    <button
                      type="button"
                      disabled={busyId === q.id}
                      onClick={() => respondQuestion(q.id, 'dismissed')}
                      className="h-10 shrink-0 rounded-xl border border-[var(--border)] px-2.5 text-xs opacity-75 dark:border-[var(--line-strong)]"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => runJob('build_outfits')}
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-[var(--ink)] text-xs font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-[var(--bg)]"
              >
                <span>{busyId === 'build_outfits' ? '⏳' : '✨'}</span>
                <span>Generate outfits</span>
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => runJob('discover_shopping')}
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-white text-xs font-semibold disabled:opacity-40 dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                <span>{busyId === 'discover_shopping' ? '⏳' : '🔎'}</span>
                <span>Discover Picks</span>
              </button>
            </div>

            <button type="button" className="ui-button" disabled={busyId!==null} onClick={async()=>{setBusyId('refresh');try{await onRefresh()}finally{setBusyId(null)}}}>{busyId==='refresh'?'Refreshing…':'Refresh tasks'}</button>
            <details className="ui-panel text-xs"><summary className="cursor-pointer">Technical details</summary><p className="mt-2">{(totalInput + totalOutput).toLocaleString()} logged tokens · estimated {estimateGeminiCostUsd(totalInput, totalOutput, 'pro')}</p><button type="button" className="ui-button mt-3" disabled={busyId!==null} onClick={()=>runJob('check_connection')}>{busyId==='check_connection'?'Checking…':'Test worker connection'}</button><p className="mt-1 text-[var(--muted)]">Checks the background worker without using AI.</p></details>

            <div className="space-y-2">
              {agentRuns.length === 0 ? (
                <p className="py-6 text-center text-xs opacity-60">
                  No tasks yet. Generate outfits or find shopping picks to get started.
                </p>
              ) : (
                agentRuns.map((run) => (
                  <div
                    key={run.id}
                    className="space-y-1 rounded-2xl border border-[var(--border)] bg-white p-3 dark:border-[var(--border)] dark:bg-[var(--surface)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{run.title || run.jobName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          run.status === 'succeeded'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : run.status === 'failed'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {statusLabel(run.status)}{runDelayed(run) ? ' · Delayed' : ''}
                      </span>
                    </div>
                    {runDelayed(run) && <p className="text-xs text-[var(--caution)]">This task is taking longer than expected. Refresh to check its status.</p>}
                    {canCancelQueuedRun(run) && <button type="button" className="ui-button" disabled={busyId!==null} onClick={()=>cancelQueuedRun(run.id)}>{busyId===run.id?'Cancelling…':'Cancel queued task'}</button>}
                    {['failed','dismissed'].includes(run.status) && !agentRuns.some(a=>a.retryOf===run.id) && ['build_outfits','judge_watchlist','discover_shopping','generate_tryon','easy_intake','check_connection'].includes(run.jobName??'') && <button type="button" className="ui-button" disabled={busyId!==null} onClick={()=>setRetryConfirmId(run.id)}>{busyId===run.id?'Retrying…':'Retry task'}</button>}
                    {retryConfirmId===run.id&&<div className="ui-panel space-y-2"><p className="text-xs">{run.jobName==='check_connection'?'Retry the worker connection check?':'Retry using the current wardrobe? This may use paid AI.'}</p><div className="toolbar"><button type="button" className="ui-button" onClick={()=>setRetryConfirmId(null)}>Cancel</button><button type="button" className="ui-button ui-primary" disabled={busyId!==null} onClick={()=>retryRun(run)}>Confirm retry</button></div></div>}
                    {agentRuns.some(a=>a.retryOf===run.id)&&<p className="text-xs text-[var(--muted)]">Retried · see newer task above</p>}
                    {run.body && <p className="text-xs opacity-75">{run.body}</p>}
                    <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                      <span>{new Date(run.createdAt).toLocaleString()}</span>
                      <span>
                        {run.inputTokens + run.outputTokens > 0
                          ? `${(run.inputTokens + run.outputTokens).toLocaleString()} tok · ${estimateGeminiCostUsd(run.inputTokens, run.outputTokens, run.modelName)}`
                          : ''}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </SheetShell>
  );
}

