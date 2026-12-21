'use client';

import { useEffect, useRef, useState } from 'react';
import {
  categoryGlyph,
  formatMoney,
  mediaUrl,
  primaryMediaId,
  scenarioGlyph,
  shortPieceLabel,
  uploadMediaFile,
} from './format';
import { ItemDetailsEditor, ItemPhotoGallery } from './ItemDetailsEditor';
import { OutfitGallery } from './OutfitGallery';
import { ScenarioIcon, ThumbsDownIcon, UndoIcon, PencilIcon, MessageIcon, CheckIcon, ChevronRightIcon, FilterIcon } from './Icons';
import { CardActionBar, CardIconAction, CardMore } from './CardActions';
import { wardrobeBucket, wardrobeReviewReasons, type WardrobeBucket } from './ui-model';
import { RejectionSheet, SheetShell } from './Sheets';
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
    onGenerateTryon: (o: OutfitRecord, fix?: { fixNote?: string; fixTags?: string[]; parentMediaAssetId?: string }) => Promise<void>;
  };
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | GarmentCategory>('All');
  const [statusFilter, setStatusFilter] = useState<WardrobeBucket|'attention'>('owned');
  const [reviewFilter,setReviewFilter]=useState('all');
  const [scenarioFilter, setScenarioFilter] = useState('all');
  const [weatherFilter, setWeatherFilter] = useState('all');
  const [usageFilter, setUsageFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const pieceViews=useRef(new Map<string,{tab:'outfits'|'details';showOther:boolean}>());
  const [editingRequest,setEditingRequest]=useState<{id:string;notes:number}|null>(null);
  const [rejectingPiece,setRejectingPiece]=useState<ItemRecord|null>(null);
  const [busyPiece,setBusyPiece]=useState<string|null>(null);
  const [pieceError,setPieceError]=useState<{id:string;message:string}|null>(null);
  const [pieceNotice,setPieceNotice]=useState('');
  function openPiece(item:ItemRecord, edit=false, note=false) {
    pieceViews.current.delete(item.id);
    setEditingRequest(edit?{id:item.id,notes:note?Date.now():0}:null);
    onSelectItem(item);
  }
  async function patchPiece(item:ItemRecord,body:Record<string,unknown>,notice:string,rethrow=false) {
    if(busyPiece)return;
    setBusyPiece(item.id);setPieceError(null);setPieceNotice('');
    try {
      const res=await fetch(`/api/items/${item.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const json=await res.json();if(!res.ok)throw new Error(json.error||'Could not update piece');
      await onRefresh();setPieceNotice(notice);
    } catch(e) {
      setPieceError({id:item.id,message:e instanceof Error?e.message:'Could not update piece'});
      if(rethrow)throw e;
    } finally {setBusyPiece(null);}
  }
  const pieceRejectDialog=rejectingPiece&&<RejectionSheet title={`Retire "${shortPieceLabel(rejectingPiece)}"`} initialReasons={rejectingPiece.rejectionReasons} initialNote={rejectingPiece.rejectReason} onClose={()=>setRejectingPiece(null)} onConfirm={async(reasons,note)=>{await patchPiece(rejectingPiece,{status:'Out of style',stage:'archived',isRejected:true,rejectionReasons:reasons,rejectReason:note},'Marked out of style',true)}}/>;
  function renderActions(item:ItemRecord,onEdit:(note:boolean)=>void) {
    const canRestore=item.isRejected&&item.status==='Out of style';
    return <CardActionBar change={<CardIconAction label="Edit piece" disabled={busyPiece!==null} onClick={()=>onEdit(false)}><PencilIcon size={19}/></CardIconAction>}>
      {canRestore?<CardIconAction label="Undo rejection" pressed disabled={busyPiece!==null} onClick={()=>void patchPiece(item,{stage:'owned',status:'Kept',isRejected:false,rejectionReasons:[]},'Restored to wardrobe')}><UndoIcon size={19}/></CardIconAction>:
        !item.isRejected&&<CardIconAction label="Out of style" disabled={busyPiece!==null} onClick={()=>setRejectingPiece(item)}><ThumbsDownIcon size={19}/></CardIconAction>}
      {item.stage==='ordered'&&<CardMore title={shortPieceLabel(item)} disabled={busyPiece!==null} actions={[{label:'Mark received',icon:<CheckIcon size={19}/>,onSelect:()=>void patchPiece(item,{stage:'owned',status:'Kept'},'Marked received')}]}/>}
      <CardIconAction label={item.notes?'Edit comment':'Add comment'} disabled={busyPiece!==null} onClick={()=>onEdit(true)}><MessageIcon size={19}/></CardIconAction>
    </CardActionBar>;
  }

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
      <>
      {pieceNotice&&<p role="status" className="text-sm text-[var(--muted)]">{pieceNotice}</p>}
      {pieceError?.id===freshItem.id&&<p role="alert" className="text-sm text-[var(--caution)]">{pieceError.message}</p>}
      <PieceDetailView
        key={freshItem.id}
        userId={userId}
        item={freshItem}
        outfits={outfits.filter((o) => o.items.some((e) => e.itemId === freshItem.id))}
        scenarios={scenarios}
        itemById={itemById}
        scenarioById={scenarioById}
        onBack={() => {setEditingRequest(null);onSelectItem(null)}} backLabel={backLabel}
        onSelectItem={(it) => openPiece(it)}
        editingRequest={editingRequest?.id===freshItem.id?editingRequest:null}
        viewMemory={pieceViews.current}
        renderActions={renderActions}
        onRefresh={onRefresh}
        outfitCardHandlers={outfitCardHandlers}
      />
      {pieceRejectDialog}
      </>
    );
  }

  const filtersChanged =
    statusFilter !== 'owned' ||
    reviewFilter !== 'all' ||
    categoryFilter !== 'All' ||
    scenarioFilter !== 'all' ||
    weatherFilter !== 'all' ||
    usageFilter !== 'all';

  return (
    <div className="space-y-3.5">
      {/* Search & Filters Toolbar (consistent with Outfits page) */}
      <div className="flex items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search wardrobe"
          placeholder="Search wardrobe…"
          className="h-11 flex-1 rounded-2xl border border-[var(--border)] bg-white px-4 text-sm outline-none focus:border-[var(--ink)] dark:border-[var(--border)] dark:bg-[var(--bg)] dark:focus:border-white"
        />
        <button
          type="button"
          className="ui-button shrink-0"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(true)}
        >
          <FilterIcon size={16} />
          Filters{filtersChanged ? ' •' : ''}
        </button>
      </div>

      {showFilters && (
        <SheetShell title="Filters" onClose={() => setShowFilters(false)}>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--muted)]">Status</p>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['owned', 'Owned'],
                  ['ordered', 'Ordered'],
                  ['review', 'Unconfirmed'],
                  ['archived', 'Archived'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className="ui-chip"
                    aria-pressed={statusFilter === val}
                    onClick={() => setStatusFilter(val)}
                  >
                    {label} · {wardrobeItems.filter((i) => wardrobeBucket(i) === val).length}
                  </button>
                ))}
                <button
                  type="button"
                  className="ui-chip"
                  aria-pressed={statusFilter === 'attention'}
                  onClick={() => {
                    setStatusFilter('attention');
                    setReviewFilter('all');
                  }}
                >
                  Needs attention · {wardrobeItems.filter((i) => wardrobeReviewReasons(i).length).length}
                </button>
              </div>
              {statusFilter === 'attention' && (
                <select
                  className="ui-button w-full"
                  aria-label="Review issue"
                  value={reviewFilter}
                  onChange={(e) => setReviewFilter(e.target.value)}
                >
                  <option value="all">All issues</option>
                  {['Missing photo', 'Missing details', 'Untagged', 'Unconfirmed'].map((r) => (
                    <option key={r} value={r}>
                      {r} · {wardrobeItems.filter((i) => wardrobeReviewReasons(i).includes(r)).length}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--muted)]">Category</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className="ui-chip"
                  aria-pressed={categoryFilter === 'All'}
                  onClick={() => setCategoryFilter('All')}
                >
                  All
                </button>
                {GARMENT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className="ui-chip"
                    aria-pressed={categoryFilter === cat}
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {categoryGlyph(cat)} {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <label className="space-y-1 text-xs font-semibold text-[var(--muted)]">
                Occasion
                <select
                  aria-label="Occasion"
                  className="ui-button w-full"
                  value={scenarioFilter}
                  onChange={(e) => setScenarioFilter(e.target.value)}
                >
                  <option value="all">All occasions</option>
                  <option value="untagged">Untagged</option>
                  {scenarios.filter((s) => s.isActive).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold text-[var(--muted)]">
                Weather
                <select
                  aria-label="Weather"
                  className="ui-button w-full"
                  value={weatherFilter}
                  onChange={(e) => setWeatherFilter(e.target.value)}
                >
                  <option value="all">All weather</option>
                  <option value="Hot">Hot</option>
                  <option value="Cold">Cold</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold text-[var(--muted)]">
                Outfit usage
                <select
                  aria-label="Outfit usage"
                  className="ui-button w-full"
                  value={usageFilter}
                  onChange={(e) => setUsageFilter(e.target.value)}
                >
                  <option value="all">All usage</option>
                  <option value="unused">No active outfits</option>
                  <option value="used">Used in outfits</option>
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                className="text-xs underline"
                onClick={() => {
                  setStatusFilter('owned');
                  setCategoryFilter('All');
                  setScenarioFilter('all');
                  setWeatherFilter('all');
                  setUsageFilter('all');
                  setReviewFilter('all');
                }}
              >
                Clear filters
              </button>
              <button
                type="button"
                className="ui-button ui-primary"
                onClick={() => setShowFilters(false)}
              >
                Done
              </button>
            </div>
          </div>
        </SheetShell>
      )}
      {pieceNotice&&<p role="status" className="text-sm text-[var(--muted)]">{pieceNotice}</p>}
      {pieceError&&<p role="alert" className="text-sm text-[var(--caution)]">{pieceError.message}</p>}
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
              <article key={it.id} className="entity-piece-card flex flex-col">
                <button type="button" className="card-media-open w-full" aria-label={`Open ${shortPieceLabel(it)}`} onClick={()=>openPiece(it)}>
                <div className="relative aspect-[4/5] w-full bg-[var(--collage)] p-2">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl(thumb)}
                      alt={shortPieceLabel(it)}
                      loading="lazy"
                      className="h-full w-full rounded-2xl object-contain"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-4xl text-[var(--collage-ink)]">
                      {categoryGlyph(it.category)}
                    </div>
                  )}
                  <span className="absolute right-2.5 top-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)] shadow-xs dark:bg-black/70 dark:text-white">
                    {it.liveUsageCount} {it.liveUsageCount === 1 ? 'outfit' : 'outfits'}
                  </span>
                </div>
                </button>
                <div className="space-y-0.5 p-2.5">
                  {it.brandName && (
                    <p className="truncate text-[11px] font-medium text-[var(--muted)] dark:text-[var(--muted)]">
                      {it.brandName}
                    </p>
                  )}
                  <button type="button" className="card-title-open text-xs font-semibold leading-snug" onClick={()=>openPiece(it)}>
                    <span className="line-clamp-2">{shortPieceLabel(it)}</span><ChevronRightIcon size={14}/>
                  </button>
                  <p className="pt-0.5 text-[11px] opacity-60">
                    {it.category}

                  </p>
                  {statusFilter==='attention'&&<div className="flex flex-wrap gap-1 pt-1">{wardrobeReviewReasons(it).map(r=><span key={r} className="rounded-full bg-[var(--caution-soft)] px-2 py-0.5 text-[10px] text-[var(--caution)]">{r}</span>)}</div>}
                  <div className="flex flex-wrap gap-2 pt-1 text-[var(--muted)]">{it.scenarioIds.length ? it.scenarioIds.map(id=>{const sc=scenarioById.get(id);return sc?<span key={id} title={sc.name} aria-label={sc.name}><ScenarioIcon name={sc.name} slug={sc.slug} size={15}/></span>:null}) : <span className="text-[10px]">Untagged</span>}</div>
                  {renderActions(it,note=>openPiece(it,true,note))}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {pieceRejectDialog}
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
  editingRequest,
  viewMemory,
  renderActions,
}: {
  userId: string;
  item: ItemRecord;
  editingRequest: {id:string;notes:number}|null;
  viewMemory: Map<string,{tab:'outfits'|'details';showOther:boolean}>;
  renderActions: (item:ItemRecord,onEdit:(note:boolean)=>void)=>React.ReactNode;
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
    onGenerateTryon: (o: OutfitRecord, fix?: { fixNote?: string; fixTags?: string[]; parentMediaAssetId?: string }) => Promise<void>;
  };
}) {
  const [subTab, setSubTab] = useState<'outfits' | 'details' | 'edit'>(editingRequest?'edit':viewMemory.get(item.id)?.tab??'details');
  const [noteFocus,setNoteFocus]=useState(editingRequest?.notes??0);
  function startEdit(note:boolean){setNoteFocus(note?Date.now():0);setSubTab('edit');}
  const [showOther, setShowOther] = useState(viewMemory.get(item.id)?.showOther??false);
  useEffect(()=>{viewMemory.set(item.id,{tab:subTab==='outfits'?'outfits':'details',showOther});},[item.id,subTab,showOther,viewMemory]);
  const live = outfits.filter(o=>o.isLive);
  const other = outfits.filter(o=>!o.isLive);
  const thumb=primaryMediaId(item.media);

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

      {renderActions(item,startEdit)}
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
          onClick={() => setSubTab('details')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab !== 'outfits'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Details
        </button>
      </div>

      {subTab === 'outfits' ? (
        <div className="space-y-4">
          {other.length > 0 && <div className="toolbar"><button type="button" className="ui-chip" aria-pressed={!showOther} onClick={()=>setShowOther(false)}>Active · {live.length}</button><button type="button" className="ui-chip" aria-pressed={showOther} onClick={()=>setShowOther(true)}>Other · {other.length}</button></div>}
          {(showOther?other:live).length===0?<div className="empty-state">No outfits in this view.</div>:<OutfitGallery key={String(showOther)} navigationKey={`piece:${item.id}:${showOther}`} outfits={showOther?other:live} itemById={itemById} scenarioById={scenarioById} handlers={outfitCardHandlers} onSelectItem={onSelectItem}/>}

        </div>
      ) : subTab==='edit' ? (
        <div className="space-y-2"><button type="button" className="ui-button" onClick={()=>setSubTab('details')}>← Details</button><ItemDetailsEditor item={item} scenarios={scenarios} userId={userId} onRefresh={onRefresh} focusNotes={noteFocus} hideLifecycleActions/></div>
      ) : (
        <div className="space-y-3">
          <div className="max-w-md"><ItemPhotoGallery key={item.id} item={item}/></div>
          <div className="flex flex-wrap gap-2 text-xs text-[var(--muted)]">{item.scenarioIds.map(id=>scenarioById.get(id)).filter(Boolean).map(sc=><span key={sc!.id} className="inline-flex items-center gap-1"><ScenarioIcon name={sc!.name} slug={sc!.slug}/>{sc!.name}</span>)}</div>
          {item.notes&&<p className="whitespace-pre-wrap text-sm text-[var(--muted)]">{item.notes}</p>}
          {!!item.rejectionReasons.length&&<p className="text-sm text-[var(--muted)]">{item.rejectionReasons.join(', ')} {item.rejectReason}</p>}
          {item.productUrl&&<a href={item.productUrl} target="_blank" rel="noreferrer" className="text-sm underline">Open retailer ↗</a>}
        </div>
      )}
    </div>
  );
}

