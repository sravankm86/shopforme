'use client';

import { useState } from 'react';
import {
  BagIcon,
  LockIcon,
  ScenarioIcon,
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

function SheetShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[var(--bg)] shadow-2xl sm:rounded-3xl dark:bg-[#161618]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5 dark:border-[var(--border)]">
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
        <div className="overflow-y-auto px-5 py-4 safe-pb">{children}</div>
      </div>
    </div>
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
          Why didn&apos;t this work? Your feedback teaches the styling agent what to avoid.
        </p>
        <div className="grid grid-cols-3 gap-2">
          {REJECTION_REASONS.map((r) => {
            const active = selected.includes(r);
            return (
              <button
                key={r}
                type="button"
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
          disabled={busy}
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
  const hasAny = scenario !== 'all' || weather !== 'All' || status !== 'all';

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
                ['live', 'Live', null],
                ['locked', 'Locked', LockIcon],
                ['tentative', 'Watchlist', BagIcon],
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
// 3. Create / Edit Outfit Sheet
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
  const [scenarioId, setScenarioId] = useState(
    existing?.scenarioId || activeScenarios[0]?.id || scenarios[0]?.id || '',
  );
  const [name, setName] = useState(existing?.name || '');
  const [edges, setEdges] = useState<OutfitEdge[]>(existing?.items || []);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ownedItems = items.filter((i) => i.stage === 'owned' && !i.isRejected && i.status === 'Kept');
  const filtered = ownedItems.filter((i) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${i.brandName} ${i.name} ${i.shortName} ${i.category} ${i.color}`.toLowerCase().includes(q);
  });

  function defaultRoleFor(item: ItemRecord): 'base' | 'warm' | 'insulation' {
    if (item.layer === 'Warm') return 'warm';
    if (item.layer === 'Insulation') return 'insulation';
    return 'base';
  }

  function toggleItem(item: ItemRecord) {
    setEdges((prev) => {
      const exists = prev.some((e) => e.itemId === item.id);
      if (exists) return prev.filter((e) => e.itemId !== item.id);
      return [...prev, { itemId: item.id, role: defaultRoleFor(item) }];
    });
  }

  async function handleSave() {
    if (!scenarioId) {
      setError('Pick an occasion first.');
      return;
    }
    if (!edges.length) {
      setError('Select at least one garment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(existing ? `/api/outfits/${existing.id}` : '/api/outfits', {
        method: existing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          existing
            ? { scenarioId, name, items: edges }
            : { userId, scenarioId, name, items: edges },
        ),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save outfit');
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  const selectedSet = new Set(edges.map((e) => e.itemId));

  return (
    <SheetShell title={existing ? `Edit Outfit #${existing.outfitNumber}` : 'New Manual Outfit'} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-medium">
            <span className="opacity-70">Occasion</span>
            <select
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            >
              {activeScenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {scenarioGlyph(s)} {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="opacity-70">Name (optional)</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Navy Linen Workday"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold opacity-70">
              Pieces Selected ({edges.length})
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search closet..."
              className="h-9 w-44 rounded-lg border border-[var(--border)] bg-white px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
          </div>
          <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-2xl border border-[var(--border)] bg-white p-2 dark:border-[var(--border)] dark:bg-[var(--surface)]">
            {filtered.slice(0, 80).map((it) => {
              const checked = selectedSet.has(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => toggleItem(it)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                    checked
                      ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="truncate font-medium">
                    {categoryGlyph(it.category)} {shortPieceLabel(it)}
                    {it.brandName ? ` · ${it.brandName}` : ''}
                  </span>
                  <span className="ml-2 shrink-0 text-[10px] opacity-75">{it.layer}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && <p className="text-xs font-medium text-red-600">{error}</p>}

        <button
          type="button"
          disabled={busy}
          onClick={handleSave}
          className="h-12 w-full rounded-2xl bg-[var(--ink)] text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[var(--bg)]"
        >
          {busy ? 'Saving...' : existing ? 'Save Changes' : 'Create Outfit'}
        </button>
      </div>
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
      setMessage('Queued with Gemini Flash! It will appear shortly in Inbox & your closet.');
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
    setBusy(true);
    setError(null);
    try {
      const parsedPrice = priceText.trim() ? Math.round(Number(priceText) * 100) : null;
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

      if (photoFile) {
        await uploadMediaFile(photoFile, 'item', json.item.id, userId, true);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item');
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
              onClick={() => setStage(st)}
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
              Paste any store URL (Zara, Uniqlo, Banana Republic, etc.) or quick description. Gemini Flash extracts brand, category, layer, color, and price automatically.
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
              <input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Brand (e.g. Zara)"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Item name *"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                {GARMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={layer}
                onChange={(e) => setLayer(e.target.value as GarmentLayer)}
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                {GARMENT_LAYERS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Color"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <input
                value={sizeLabel}
                onChange={(e) => setSizeLabel(e.target.value)}
                placeholder="Size"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <select
                value={weatherMode}
                onChange={(e) => setWeatherMode(e.target.value as WeatherMode)}
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              >
                <option value="All">All Weather</option>
                <option value="Hot">Hot Only</option>
                <option value="Cold">Cold Only</option>
              </select>
              <input
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                type="number"
                step="0.01"
                placeholder="Price ($)"
                className="h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
            </div>

            <input
              value={productUrl}
              onChange={(e) => setProductUrl(e.target.value)}
              placeholder="Product URL (optional)"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-[#D6D3CD] bg-white px-3.5 py-3 text-xs font-medium dark:border-[var(--line-strong)] dark:bg-[var(--surface)]">
              <span>{photoFile ? `📷 ${photoFile.name}` : '📷 Upload photo (Camera / Library → R2)'}</span>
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
                        type="button"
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

            {error && <p className="text-xs font-medium text-red-600">{error}</p>}

            <button
              type="button"
              disabled={busy}
              onClick={handleManualAdd}
              className="h-12 w-full rounded-2xl bg-[var(--ink)] text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[var(--bg)]"
            >
              {busy ? 'Saving...' : 'Save Item'}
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
  onClose,
  onRefresh,
  onTriggerAgent,
}: {
  userId: string;
  questions: ActivityRecord[];
  agentRuns: ActivityRecord[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onTriggerAgent: (job: 'build_outfits' | 'discover_shopping') => Promise<void>;
}) {
  const openQuestions = questions.filter((q) => q.status === 'open');
  const [tab, setTab] = useState<'questions' | 'agents'>(
    openQuestions.length > 0 ? 'questions' : 'agents',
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

  async function runJob(job: 'build_outfits' | 'discover_shopping') {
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

  const totalInput = agentRuns.reduce((s, r) => s + (r.inputTokens || 0), 0);
  const totalOutput = agentRuns.reduce((s, r) => s + (r.outputTokens || 0), 0);

  return (
    <SheetShell title="Inbox & Managed Agents" onClose={onClose}>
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
            Agent Runs ({agentRuns.length})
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
                      disabled={busyId === q.id}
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
                <span>Build Outfits</span>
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

            <div className="flex items-center justify-between rounded-2xl bg-[var(--surface)] px-3.5 py-2.5 text-xs dark:bg-[var(--surface)]">
              <span className="font-medium">Total Logged Usage</span>
              <span className="font-semibold">
                {(totalInput + totalOutput).toLocaleString()} tok · {estimateGeminiCostUsd(totalInput, totalOutput, 'pro')}
              </span>
            </div>

            <div className="space-y-2">
              {agentRuns.length === 0 ? (
                <p className="py-6 text-center text-xs opacity-60">
                  No managed agent runs yet. Tap Build Outfits or Discover Picks above to launch one via Inngest + Gemini.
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
                        {run.status}
                      </span>
                    </div>
                    {run.body && <p className="text-xs opacity-75">{run.body}</p>}
                    <div className="flex items-center justify-between text-[11px] opacity-55">
                      <span>{run.modelName || 'gemini'}</span>
                      <span>
                        {run.inputTokens + run.outputTokens > 0
                          ? `${(run.inputTokens + run.outputTokens).toLocaleString()} tok · ${estimateGeminiCostUsd(run.inputTokens, run.outputTokens, run.modelName)}`
                          : new Date(run.createdAt).toLocaleString()}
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
