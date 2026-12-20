'use client';

import { useState } from 'react';
import {
  categoryGlyph,
  formatMoney,
  mediaUrl,
  primaryMediaId,
  scenarioGlyph,
  shortPieceLabel,
  uploadMediaFile,
} from './format';
import { OutfitGallery } from './OutfitGallery';
import { ScenarioIcon } from './Icons';
import { wardrobeBucket, type WardrobeBucket } from './ui-model';
import { RejectionSheet } from './Sheets';
import {
  GARMENT_CATEGORIES,
  GARMENT_LAYERS,
  type GarmentCategory,
  type GarmentLayer,
  type ItemRecord,
  type OutfitRecord,
  type PieceStatus,
  type RejectionReason,
  type ScenarioRecord,
  type WeatherMode,
} from './types';

export function WardrobeTab({
  userId,
  items,
  outfits,
  scenarios,
  itemById,
  scenarioById,
  selectedItem,
  onSelectItem,
  onOpenAdd,
  onRefresh,
  outfitCardHandlers,
}: {
  userId: string;
  items: ItemRecord[];
  outfits: OutfitRecord[];
  scenarios: ScenarioRecord[];
  itemById: Map<string, ItemRecord>;
  scenarioById: Map<string, ScenarioRecord>;
  selectedItem: ItemRecord | null;
  onSelectItem: (item: ItemRecord | null) => void;
  onOpenAdd: () => void;
  onRefresh: () => Promise<void>;
  outfitCardHandlers: {
    onToggleLock: (o: OutfitRecord) => Promise<void>;
    onOpenReject: (o: OutfitRecord) => void;
    onUndoReject: (o: OutfitRecord) => Promise<void>;
    onSaveNote: (o: OutfitRecord, note: string) => Promise<void>;
    onEdit: (o: OutfitRecord) => void;
    onGenerateTryon: (o: OutfitRecord) => Promise<void>;
  };
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | GarmentCategory>('All');
  const [statusFilter, setStatusFilter] = useState<WardrobeBucket>('owned');
  const [scenarioFilter, setScenarioFilter] = useState('all');
  const [weatherFilter, setWeatherFilter] = useState('all');
  const [usageFilter, setUsageFilter] = useState('all');

  const wardrobeItems = items.filter((i) => i.stage !== 'watchlist');

  const visible = wardrobeItems.filter((it) => {
    if (wardrobeBucket(it) !== statusFilter) return false;
    if (scenarioFilter !== 'all' && (scenarioFilter === 'untagged' ? it.scenarioIds.length > 0 : !it.scenarioIds.includes(scenarioFilter))) return false;
    if (weatherFilter !== 'all' && it.weatherMode !== weatherFilter && it.weatherMode !== 'All') return false;
    if (usageFilter === 'unused' && it.liveUsageCount !== 0) return false;
    if (usageFilter === 'used' && it.liveUsageCount === 0) return false;
    if (categoryFilter !== 'All' && it.category !== categoryFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${it.brandName} ${it.name} ${it.shortName} ${it.color} ${it.category}`.toLowerCase().includes(q);
  });

  if (selectedItem) {
    const freshItem = itemById.get(selectedItem.id) ?? selectedItem;
    return (
      <PieceDetailView
        key={freshItem.id}
        userId={userId}
        item={freshItem}
        outfits={outfits.filter((o) => o.items.some((e) => e.itemId === freshItem.id))}
        scenarios={scenarios}
        itemById={itemById}
        scenarioById={scenarioById}
        onBack={() => onSelectItem(null)}
        onSelectItem={(it) => onSelectItem(it)}
        onRefresh={onRefresh}
        outfitCardHandlers={outfitCardHandlers}
      />
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Search & Add Row */}
      <div className="flex items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search wardrobe" placeholder="Search wardrobe…"
          className="h-11 flex-1 rounded-2xl border border-[var(--border)] bg-white px-4 text-sm outline-none focus:border-[var(--ink)] dark:border-[var(--border)] dark:bg-[var(--bg)] dark:focus:border-white"
        />
        <button
          type="button"
          onClick={onOpenAdd}
          className="h-11 shrink-0 rounded-2xl bg-[var(--ink)] px-4 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
        >
          + Add
        </button>
      </div>

      <div className="toolbar">
        {([['owned','Owned'],['ordered','Ordered'],['review','To review'],['archived','Archived']] as const).map(([val,label])=><button key={val} type="button" className="ui-chip" aria-pressed={statusFilter===val} onClick={()=>setStatusFilter(val)}>{label} · {wardrobeItems.filter(i=>wardrobeBucket(i)===val).length}</button>)}
      </div>

      {/* Category Filter Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setCategoryFilter('All')}
          className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold ${
            categoryFilter === 'All'
              ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
              : 'border border-[var(--border)] bg-white dark:border-[var(--border)] dark:bg-[var(--bg)]'
          }`}
        >
          All
        </button>
        {GARMENT_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`h-9 shrink-0 rounded-full px-3 text-xs font-medium ${
              categoryFilter === cat
                ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                : 'border border-[var(--border)] bg-white dark:border-[var(--border)] dark:bg-[var(--bg)]'
            }`}
          >
            {categoryGlyph(cat)} {cat}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <select aria-label="Occasion" className="ui-button" value={scenarioFilter} onChange={e=>setScenarioFilter(e.target.value)}><option value="all">All occasions</option><option value="untagged">Untagged</option>{scenarios.filter(s=>s.isActive).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label="Weather" className="ui-button" value={weatherFilter} onChange={e=>setWeatherFilter(e.target.value)}><option value="all">All weather</option><option>Hot</option><option>Cold</option></select>
        <select aria-label="Outfit usage" className="ui-button" value={usageFilter} onChange={e=>setUsageFilter(e.target.value)}><option value="all">All usage</option><option value="unused">No active outfits</option><option value="used">Used in outfits</option></select>
        <button type="button" className="text-xs underline" onClick={()=>{setSearch('');setCategoryFilter('All');setScenarioFilter('all');setWeatherFilter('all');setUsageFilter('all')}}>Clear filters</button>
      </div>
      <p className="text-sm text-[var(--muted)]">{visible.length} pieces</p>
      {/* Editorial Grid */}
      {visible.length === 0 ? (
        <div className="rounded-3xl border border-[var(--border)] bg-white p-10 text-center text-sm opacity-70 dark:border-[var(--border)] dark:bg-[var(--bg)]">
          No pieces match your filter.
        </div>
      ) : (
        <div className="wardrobe-grid">
          {visible.map((it) => {
            const thumb = primaryMediaId(it.media);
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => onSelectItem(it)}
                className="flex flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-white text-left transition active:scale-[0.98] dark:border-[var(--border)] dark:bg-[var(--bg)]"
              >
                <div className="relative aspect-[4/5] w-full bg-[var(--surface)] p-2 dark:bg-[var(--surface)]">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl(thumb)}
                      alt={shortPieceLabel(it)}
                      loading="lazy"
                      className="h-full w-full rounded-2xl object-contain"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-4xl opacity-60">
                      {categoryGlyph(it.category)}
                    </div>
                  )}
                  <span className="absolute right-2.5 top-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)] shadow-xs dark:bg-black/70 dark:text-white">
                    {it.liveUsageCount} {it.liveUsageCount === 1 ? 'outfit' : 'outfits'}
                  </span>
                </div>
                <div className="space-y-0.5 p-3">
                  {it.brandName && (
                    <p className="truncate text-[11px] font-medium text-[var(--muted)] dark:text-[var(--muted)]">
                      {it.brandName}
                    </p>
                  )}
                  <p className="line-clamp-2 text-xs font-semibold leading-snug">
                    {shortPieceLabel(it)}
                  </p>
                  <p className="pt-0.5 text-[11px] opacity-60">
                    {it.category}

                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 text-[var(--muted)]">{it.scenarioIds.length ? it.scenarioIds.map(id=>{const sc=scenarioById.get(id);return sc?<span key={id} title={sc.name} aria-label={sc.name}><ScenarioIcon name={sc.name} slug={sc.slug} size={15}/></span>:null}) : <span className="text-[10px]">Untagged</span>}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PieceDetailView({
  userId,
  item,
  outfits,
  scenarios,
  itemById,
  scenarioById,
  onBack,
  onSelectItem,
  onRefresh,
  outfitCardHandlers,
}: {
  userId: string;
  item: ItemRecord;
  outfits: OutfitRecord[];
  scenarios: ScenarioRecord[];
  itemById: Map<string, ItemRecord>;
  scenarioById: Map<string, ScenarioRecord>;
  onBack: () => void;
  onSelectItem: (item: ItemRecord) => void;
  onRefresh: () => Promise<void>;
  outfitCardHandlers: {
    onToggleLock: (o: OutfitRecord) => Promise<void>;
    onOpenReject: (o: OutfitRecord) => void;
    onUndoReject: (o: OutfitRecord) => Promise<void>;
    onSaveNote: (o: OutfitRecord, note: string) => Promise<void>;
    onEdit: (o: OutfitRecord) => void;
    onGenerateTryon: (o: OutfitRecord) => Promise<void>;
  };
}) {
  const [subTab, setSubTab] = useState<'outfits' | 'edit'>('edit');
  const [showOther, setShowOther] = useState(false);
  const live = outfits.filter(o=>o.isLive);
  const other = outfits.filter(o=>!o.isLive);
  const [name, setName] = useState(item.name);
  const [shortName, setShortName] = useState(item.shortName);
  const [brandName, setBrandName] = useState(item.brandName);
  const [category, setCategory] = useState<GarmentCategory>(item.category);
  const [layer, setLayer] = useState<GarmentLayer>(item.layer);
  const [color, setColor] = useState(item.color);
  const [sizeLabel, setSizeLabel] = useState(item.sizeLabel);
  const [weatherMode, setWeatherMode] = useState<WeatherMode>(item.weatherMode);
  const [status, setStatus] = useState<PieceStatus>(item.status);
  const [notes, setNotes] = useState(item.notes);
  const [scenarioIds, setScenarioIds] = useState<string[]>(item.scenarioIds);
  const [showRejectSheet, setShowRejectSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const thumb = primaryMediaId(item.media);
  const activeScenarios = scenarios.filter((s) => s.isActive);

  async function handleSave() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          shortName,
          brandName,
          category,
          layer,
          color,
          sizeLabel,
          weatherMode,
          status,
          notes,
          scenarioIds,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update piece');
      await onRefresh();
      setMsg('Saved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleOutOfStyle(reasons: RejectionReason[], note: string) {
    const res = await fetch(`/api/items/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'Out of style',
        stage: 'archived',
        isRejected: true,
        rejectionReasons: reasons,
        rejectReason: note,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not mark out of style');
    await onRefresh();
  }

  async function handlePhotoUpload(file: File) {
    setUploading(true);
    setError(null);
    try {
      await uploadMediaFile(file, 'item', item.id, userId, item.media.length === 0);
      await onRefresh();
      setMsg('Photo uploaded');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-white px-3.5 text-xs font-semibold dark:border-[var(--border)] dark:bg-[var(--bg)]"
      >
        ← Back to Wardrobe
      </button>

      {/* Piece Header Card */}
      <div className="flex gap-3.5 rounded-3xl border border-[var(--border)] bg-white p-3.5 dark:border-[var(--border)] dark:bg-[var(--bg)]">
        <div className="h-24 w-20 shrink-0 overflow-hidden rounded-2xl bg-[var(--surface)] p-1 dark:bg-[var(--surface)]">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaUrl(thumb)} alt={item.name} className="h-full w-full object-contain" />
          ) : (
            <div className="flex h-full items-center justify-center text-3xl">
              {categoryGlyph(item.category)}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-medium text-[var(--muted)] dark:text-[var(--muted)]">
            {item.brandName || item.category} · {item.stage} · {item.status}
          </p>
          <h2 className="text-base font-semibold leading-snug">{item.name}</h2>
          <p className="text-xs opacity-70">
            {item.layer} · {item.weatherMode}
            {item.sizeLabel ? ` · Size ${item.sizeLabel}` : ''}
            {item.priceCents ? ` · ${formatMoney(item.priceCents, item.currency)}` : ''}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--surface-hover)] p-1 dark:bg-[#202024]">
        <button
          type="button"
          onClick={() => setSubTab('outfits')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'outfits'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Outfits ({live.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('edit')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'edit'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Details & Edit
        </button>
      </div>

      {subTab === 'outfits' ? (
        <div className="space-y-4">
          {other.length > 0 && <div className="toolbar"><button type="button" className="ui-chip" aria-pressed={!showOther} onClick={()=>setShowOther(false)}>Active · {live.length}</button><button type="button" className="ui-chip" aria-pressed={showOther} onClick={()=>setShowOther(true)}>Other · {other.length}</button></div>}
          {(showOther?other:live).length===0?<div className="empty-state">No outfits in this view.</div>:<OutfitGallery outfits={showOther?other:live} itemById={itemById} scenarioById={scenarioById} handlers={outfitCardHandlers} onSelectItem={onSelectItem}/>}

        </div>
      ) : (
        <div className="space-y-3 rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]">
          <div className="grid grid-cols-2 gap-2.5">
            <input
              aria-label="Brand" value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="Brand"
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
            <input
              aria-label="Short name" value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="Short name"
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
          </div>
          <input
            aria-label="Full item name" value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full item name"
            className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              aria-label="Category" value={category}
              onChange={(e) => setCategory(e.target.value as GarmentCategory)}
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            >
              {GARMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Layer" value={layer}
              onChange={(e) => setLayer(e.target.value as GarmentLayer)}
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            >
              {GARMENT_LAYERS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <input
              aria-label="Color" value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="Color"
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
            <input
              aria-label="Size" value={sizeLabel}
              onChange={(e) => setSizeLabel(e.target.value)}
              placeholder="Size"
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            />
            <select
              aria-label="Weather" value={weatherMode}
              onChange={(e) => setWeatherMode(e.target.value as WeatherMode)}
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            >
              <option value="All">All Weather</option>
              <option value="Hot">Hot</option>
              <option value="Cold">Cold</option>
            </select>
            <select
              aria-label="Condition" value={status}
              onChange={(e) => setStatus(e.target.value as PieceStatus)}
              className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
            >
              {(['Kept', 'Unconfirmed', 'Return started', 'Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style'] as const).map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ),
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Occasions</p>
            <div className="flex flex-wrap gap-1.5">
              {activeScenarios.map((sc) => {
                const on = scenarioIds.includes(sc.id);
                return (
                  <button
                    key={sc.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setScenarioIds((prev) =>
                        on ? prev.filter((id) => id !== sc.id) : [...prev, sc.id],
                      )
                    }
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      on
                        ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                        : 'border border-[var(--border)] bg-[var(--bg)] dark:border-[var(--line-strong)] dark:bg-[var(--surface)]'
                    }`}
                  >
                    {scenarioGlyph(sc)} {sc.name}
                  </button>
                );
              })}
            </div>
          </div>

          <textarea
            aria-label="Notes" value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Fit / styling notes..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs outline-none dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
          />

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-[#D6D3CD] px-3.5 py-2.5 text-xs font-medium dark:border-[var(--line-strong)]">
            <span>{uploading ? 'Uploading photo...' : 'Add photo'}</span>
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handlePhotoUpload(f);
              }}
            />
          </label>

          {msg && <p className="text-xs font-medium text-emerald-600">{msg}</p>}
          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="h-11 flex-1 rounded-2xl bg-[var(--ink)] text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[var(--bg)]"
            >
              {busy ? 'Saving...' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={() => setShowRejectSheet(true)}
              className="h-11 rounded-2xl border border-red-300 px-3.5 text-xs font-semibold text-red-600 dark:border-red-900/60 dark:text-red-400"
            >
              Out of Style
            </button>
          </div>
        </div>
      )}

      {showRejectSheet && (
        <RejectionSheet
          title={`Retire "${shortPieceLabel(item)}"`}
          initialReasons={item.rejectionReasons}
          initialNote={item.rejectReason}
          onClose={() => setShowRejectSheet(false)}
          onConfirm={handleOutOfStyle}
        />
      )}
    </div>
  );
}

