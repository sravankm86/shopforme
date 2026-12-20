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
import { ItemDetailsEditor } from './ItemDetailsEditor';
import { OutfitGallery } from './OutfitGallery';
import { ScenarioIcon } from './Icons';
import { wardrobeBucket, wardrobeReviewReasons, type WardrobeBucket } from './ui-model';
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
  backLabel,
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
  backLabel: string;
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
  const [statusFilter, setStatusFilter] = useState<WardrobeBucket|'attention'>('owned');
  const [reviewFilter,setReviewFilter]=useState('all');
  const [scenarioFilter, setScenarioFilter] = useState('all');
  const [weatherFilter, setWeatherFilter] = useState('all');
  const [usageFilter, setUsageFilter] = useState('all');

  const wardrobeItems = items.filter((i) => i.stage !== 'watchlist');

  const visible = wardrobeItems.filter((it) => {
    if(statusFilter==='attention'){
      const reasons=wardrobeReviewReasons(it);
      if (!reasons.length || (reviewFilter!=='all'&&!reasons.includes(reviewFilter))) return false;
    }else if (wardrobeBucket(it) !== statusFilter) return false;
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
        onBack={() => onSelectItem(null)} backLabel={backLabel}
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

      </div>

      <div className="toolbar">
        {([['owned','Owned'],['ordered','Ordered'],['review','Unconfirmed'],['archived','Archived']] as const).map(([val,label])=><button key={val} type="button" className="ui-chip" aria-pressed={statusFilter===val} onClick={()=>setStatusFilter(val)}>{label} · {wardrobeItems.filter(i=>wardrobeBucket(i)===val).length}</button>)}
      </div>

      <div className="toolbar">
        <button type="button" className="ui-chip" aria-pressed={statusFilter==='attention'} onClick={()=>{setStatusFilter('attention');setReviewFilter('all')}}>Needs attention · {wardrobeItems.filter(i=>wardrobeReviewReasons(i).length).length}</button>
        {statusFilter==='attention'&&<select className="ui-button" aria-label="Review issue" value={reviewFilter} onChange={e=>setReviewFilter(e.target.value)}><option value="all">All issues</option>{['Missing photo','Missing details','Untagged','Unconfirmed'].map(r=><option key={r} value={r}>{r} · {wardrobeItems.filter(i=>wardrobeReviewReasons(i).includes(r)).length}</option>)}</select>}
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
        <button type="button" className="text-xs underline" onClick={()=>{setSearch('');setCategoryFilter('All');setScenarioFilter('all');setWeatherFilter('all');setUsageFilter('all');setReviewFilter('all')}}>Clear filters</button>
      </div>
      <p className="text-sm text-[var(--muted)]">{visible.length} {visible.length===1?'piece':'pieces'}</p>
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
                  {statusFilter==='attention'&&<div className="flex flex-wrap gap-1 pt-1">{wardrobeReviewReasons(it).map(r=><span key={r} className="rounded-full bg-[var(--caution-soft)] px-2 py-0.5 text-[10px] text-[var(--caution)]">{r}</span>)}</div>}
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
  backLabel,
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
  backLabel: string;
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
  const [showRejectSheet,setShowRejectSheet]=useState(false);
  const thumb=primaryMediaId(item.media);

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

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-white px-3.5 text-xs font-semibold dark:border-[var(--border)] dark:bg-[var(--bg)]"
      >
        ← Back to {backLabel}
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
        <ItemDetailsEditor item={item} scenarios={scenarios} userId={userId} onRefresh={onRefresh} onReject={()=>setShowRejectSheet(true)}/>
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

