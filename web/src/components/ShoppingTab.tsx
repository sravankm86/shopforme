'use client';

import { useEffect, useState } from 'react';
import {
  categoryGlyph,
  formatMoney,
  isDiscoveryItem,
  mediaUrl,
  primaryMediaId,
  scenarioGlyph,
  shortPieceLabel,
} from './format';
import { Field, ItemDetailsEditor, ItemPhotoGallery } from './ItemDetailsEditor';
import { OutfitGallery } from './OutfitGallery';
import { LockIcon, UnlockIcon, ThumbsDownIcon, SparklesIcon, UndoIcon, PencilIcon, MessageIcon, BagIcon, ExternalLinkIcon, ChevronRightIcon, CheckIcon, PlusIcon, CloseIcon } from './Icons';
import { CardActionBar, CardPrimaryAction, CardIconAction, CardMore } from './CardActions';
import { RejectionSheet, SheetShell } from './Sheets';
import {
  GARMENT_CATEGORIES,
  GARMENT_LAYERS,
  type GarmentCategory,
  type GarmentLayer,
  type InsightRecord,
  type InsightStatus,
  type ItemRecord,
  type OutfitRecord,
  type RejectionReason,
  type ScenarioRecord,
} from './types';

const seenShoppingOutputs = new Set<string>();

export function ShoppingTab({
  userId,
  items,
  outfits,
  insights,
  scenarios,
  itemById,
  scenarioById,
  selectedWatchlist,
  onSelectWatchlist: setSelectedWatchlist,
  onSelectLinkedItem,
  backLabel,
  onBackFromExplore,
  watchlistScenarioId,
  onOpenAddWatchlist,
  onRefresh,
  onTriggerAgent,
  outfitCardHandlers,
}: {
  userId: string;
  items: ItemRecord[];
  outfits: OutfitRecord[];
  insights: InsightRecord[];
  scenarios: ScenarioRecord[];
  itemById: Map<string, ItemRecord>;
  scenarioById: Map<string, ScenarioRecord>;
  selectedWatchlist: ItemRecord | null;
  onSelectWatchlist: (item: ItemRecord | null) => void;
  onSelectLinkedItem: (item: ItemRecord) => void;
  onBackFromExplore?: () => void;
  backLabel: string;
  watchlistScenarioId?: string | null;
  onOpenAddWatchlist: () => void;
  onRefresh: () => Promise<void>;
  onTriggerAgent: (
    job: 'judge_watchlist' | 'discover_shopping',
    extra?: { itemId?: string },
  ) => Promise<void>;
  outfitCardHandlers: {
    onToggleLock: (o: OutfitRecord) => Promise<void>;
    onOpenReject: (o: OutfitRecord) => void;
    onUndoReject: (o: OutfitRecord) => Promise<void>;
    onSaveNote: (o: OutfitRecord, note: string) => Promise<void>;
    onEdit: (o: OutfitRecord) => void;
    onGenerateTryon: (o: OutfitRecord, fix?: { fixNote?: string; fixTags?: string[]; parentMediaAssetId?: string }) => Promise<void>;
  };
}) {
  const [subTab, setSubTab] = useState<'watchlist' | 'insights' | 'discovery'>('watchlist');
  const [scopeOverride, setScopeOverride] = useState<string | null>(null);
  const scenarioScope = selectedWatchlist && watchlistScenarioId && scopeOverride !== selectedWatchlist.id ? watchlistScenarioId : null;
  const [editingProduct,setEditingProduct]=useState<string|null>(null);
  const [noteFocus,setNoteFocus]=useState(0);
  const [notice,setNotice]=useState('');
  const [purchaseItemId, setPurchaseItemId] = useState<string | null>(null);
  const [pieceSearch, setPieceSearch] = useState('');
  const [rejectingItem, setRejectingItem] = useState<ItemRecord | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Insights form state
  const [insightFilter, setInsightFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [addingInsight, setAddingInsight] = useState(false);
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [insCategory, setInsCategory] = useState<GarmentCategory | ''>('');
  const [insLayer, setInsLayer] = useState<GarmentLayer | ''>('');
  const [insScenarioId, setInsScenarioId] = useState('');
  const [editingInsightId,setEditingInsightId]=useState<string|null>(null);
  const [newInsightScenario,setNewInsightScenario]=useState('');
  const [resolvingInsight, setResolvingInsight] = useState<InsightRecord | null>(null);

  const openInsightsCount = insights.filter((g) => g.status === 'Open' || g.status === 'Accepted').length;
  const watchlistAll = items.filter((i) => i.stage === 'watchlist');
  const discoveryItems = watchlistAll.filter(isDiscoveryItem);
  const regularWatchlist = watchlistAll.filter((i) => !isDiscoveryItem(i));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const targets = subTab === 'discovery' ? discoveryItems : regularWatchlist;
    for (const it of targets) {
      if (subTab === 'discovery') {
        const pickKey = `pick:${userId}:${it.id}`;
        if (!seenShoppingOutputs.has(pickKey)) {
          seenShoppingOutputs.add(pickKey);
          void fetch('/api/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'pick', itemId: it.id, userId, event: 'seen', surface: 'discovery' }),
          }).catch(() => undefined);
        }
      }
      if (it.recommendation) {
        const judgKey = `judgment:${userId}:${it.id}:${it.recommendation}`;
        if (!seenShoppingOutputs.has(judgKey)) {
          seenShoppingOutputs.add(judgKey);
          void fetch('/api/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: 'judgment',
              itemId: it.id,
              userId,
              event: 'seen',
              surface: selectedWatchlist?.id === it.id ? 'watchlist_detail' : 'watchlist_list',
            }),
          }).catch(() => undefined);
        }
      }
    }
  }, [subTab, userId, discoveryItems, regularWatchlist, selectedWatchlist?.id]);

  async function patchItem(id: string, body: Record<string, unknown>, label: string, rethrow = false) {
    setBusyKey(`${id}:${label}`);
    setError(null);
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update watchlist item');
      await onRefresh();
      setNotice(label==='like'?'Lock updated':label==='order'?'Marked ordered':label==='own'?'Moved to wardrobe':label==='undo'?'Pass undone':'Saved');
      setPurchaseItemId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
      if (rethrow) throw err;
    } finally {
      setBusyKey(null);
    }
  }

  async function patchInsight(id: string, body: Record<string, unknown>) {
    setBusyKey(`ins:${id}`);
    setError(null);
    try {
      const res = await fetch(`/api/insights/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update insight');
      await onRefresh();
      setEditingInsightId(null);setNotice('Insight updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyKey(null);
    }
  }

  async function createInsight() {
    if (!problem.trim()) return;
    setBusyKey('new-insight');
    setError(null);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          problem: problem.trim(),
          solution: solution.trim(),
          category: insCategory || null,
          layer: insLayer || null,
          scenarioId: insScenarioId || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not create insight');
      setProblem('');
      setSolution('');
      setAddingInsight(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create insight');
    } finally {
      setBusyKey(null);
    }
  }

  async function startTask(job: 'judge_watchlist'|'discover_shopping', itemId?: string) {
    setBusyKey(job);setError(null);
    try {await onTriggerAgent(job,itemId?{itemId}:undefined)}
    catch(e){setError(e instanceof Error?e.message:'Could not start task')}
    finally{setBusyKey(null)}
  }
  const rejectDialog = rejectingItem && <RejectionSheet title={`Pass on "${shortPieceLabel(rejectingItem)}"`} initialReasons={rejectingItem.rejectionReasons} initialNote={rejectingItem.rejectReason} onClose={()=>setRejectingItem(null)} onConfirm={async(reasons:RejectionReason[],note:string)=>{await patchItem(rejectingItem.id,{decision:'Passed',isRejected:true,rejectionReasons:reasons,rejectReason:note},'pass',true)}}/>;
  const purchaseItem=purchaseItemId?itemById.get(purchaseItemId):null;
  const purchaseDialog=purchaseItem&&<SheetShell title={`Purchase · ${shortPieceLabel(purchaseItem)}`} onClose={()=>{if(busyKey===null)setPurchaseItemId(null)}}>
    <div className="space-y-3"><p className="text-sm text-[var(--muted)]">Has it arrived?</p>
      {error&&<p role="alert" className="text-sm text-[var(--caution)]">{error}</p>}
      <button type="button" className="ui-button w-full" disabled={busyKey!==null} onClick={()=>patchItem(purchaseItem.id,{stage:'ordered'},'order')}>Ordered</button>
      <button type="button" className="ui-button w-full" disabled={busyKey!==null} onClick={()=>patchItem(purchaseItem.id,{stage:'owned',status:'Kept'},'own')}>Received / owned</button>
    </div>
  </SheetShell>;
  function editProduct(item:ItemRecord,note=false,detail=false) {
    setEditingProduct(item.id);setNoteFocus(note?Date.now():0);
    if(!detail)setSelectedWatchlist(item);
  }
  function openProduct(item:ItemRecord){setEditingProduct(null);setNoteFocus(0);setSelectedWatchlist(item);}
  if (selectedWatchlist) {
    const fresh = itemById.get(selectedWatchlist.id) ?? selectedWatchlist;
    const linked = outfits.filter(o=>o.items.some(e=>e.itemId===fresh.id));
    const allPotential = linked.filter(o=>o.isTentative&&!o.isRejected&&!o.isRetired);
    const potential = allPotential.filter(o=>!scenarioScope || o.scenarioId===scenarioScope);
    const other = linked.filter(o=>!allPotential.includes(o));
    return <div className="space-y-5">
      <button type="button" className="ui-button" onClick={onBackFromExplore??(()=>setSelectedWatchlist(null))}>← {backLabel}</button>
      {error&&<p role="alert" className="text-sm text-[var(--caution)]">{error}</p>}
      {notice&&<p role="status" className="text-sm text-[var(--positive)]">{notice}</p>}
      <div className="max-w-xl space-y-3">{renderProductCard(fresh,true)}{editingProduct===fresh.id&&<div className="space-y-2"><button type="button" className="ui-button" onClick={()=>setEditingProduct(null)}>← Details</button><ItemDetailsEditor key={fresh.id} item={fresh} userId={userId} scenarios={scenarios} onRefresh={onRefresh} focusNotes={noteFocus} hideLifecycleActions={fresh.stage==='watchlist'}/></div>}</div>
      <div className="section-heading"><h2>Potential outfits</h2><p>{potential.length} {potential.length===1?'outfit':'outfits'} using this piece · {scenarioScope ? scenarioById.get(scenarioScope)?.name : 'All occasions'}</p></div>
      {watchlistScenarioId && <div className="toolbar"><button type="button" className="ui-chip" aria-pressed={Boolean(scenarioScope)} onClick={()=>setScopeOverride(null)}>{scenarioById.get(watchlistScenarioId)?.name ?? 'Selected occasion'}</button><button type="button" className="ui-chip" aria-pressed={!scenarioScope} onClick={()=>setScopeOverride(fresh.id)}>All occasions · {allPotential.length}</button></div>}
      {potential.length?<OutfitGallery key={`potential:${fresh.id}:${scenarioScope??"all"}`} navigationKey={`product:${fresh.id}:${scenarioScope??"all"}:potential`} outfits={potential} scenarioById={scenarioById} itemById={itemById} handlers={outfitCardHandlers} onSelectItem={onSelectLinkedItem}/>:<div className="empty-state">No potential outfits yet. Select Evaluate to see how this piece can work with your wardrobe.</div>}
      {other.length>0&&<details><summary className="cursor-pointer text-sm font-semibold">Other linked outfits ({other.length})</summary><div className="mt-4"><OutfitGallery key={`other:${fresh.id}`} navigationKey={`product:${fresh.id}:other`} outfits={other} scenarioById={scenarioById} itemById={itemById} handlers={outfitCardHandlers} onSelectItem={onSelectLinkedItem}/></div></details>}
      {rejectDialog}{purchaseDialog}
    </div>;
  }

  function renderProductCard(it: ItemRecord, detail = false) {
    const thumb = primaryMediaId(it.media);
    const linkedOutfits = outfits.filter(o=>o.isTentative&&!o.isRejected&&!o.isRetired&&!o.isBroken&&o.items.some(e=>e.itemId===it.id)&&(!detail||!scenarioScope||o.scenarioId===scenarioScope));
    const additionalPicks=linkedOutfits.filter(o=>o.items.some(e=>e.itemId!==it.id&&itemById.get(e.itemId)?.stage==='watchlist')).length;
    const reason=it.reason.trim();
    const summary=reason.split(/(?<=[.!?])\s+/)[0]?.slice(0,160)??'';
    const isLiked = it.decision === 'Liked';
    const isPassed = it.decision === 'Passed' || it.isRejected;

    const Media=detail?'div':'button';
    const Name=detail?'div':'button';
    return (
      <article
        key={it.id}
        className="entity-piece-card"
      >
        {detail?<ItemPhotoGallery key={it.id} item={it}/>:<Media
          {...(!detail?{type:'button' as const,onClick:()=>openProduct(it),'aria-label':`Open ${shortPieceLabel(it)}`}:{})}
          className="product-photo relative flex w-full items-center justify-center bg-[var(--collage)] p-3"
        >
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaUrl(thumb)}
              alt={it.name}
              loading="lazy"
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-5xl opacity-50">{categoryGlyph(it.category)}</span>
          )}
          <div className="absolute left-3 top-3 flex gap-1.5">
            {it.recommendation && (
              <span
                className="rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                {it.recommendation}
              </span>
            )}
            {linkedOutfits.length > 0 && (
              <span className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] dark:bg-black/75 dark:text-white">
                {linkedOutfits.length} potential {linkedOutfits.length === 1 ? 'outfit' : 'outfits'}
              </span>
            )}
          </div>
        </Media>}

        <div className="space-y-2.5 p-3.5">
          {detail&&it.recommendation&&<span className="text-xs font-medium text-[var(--muted)]">{it.recommendation}</span>}
          {isPassed&&<p className="text-xs text-[var(--muted)]">Passed</p>}
          <div className="flex items-start justify-between gap-2">
            <Name
              {...(!detail?{type:'button' as const,onClick:()=>openProduct(it),'aria-label':`Open ${shortPieceLabel(it)}`}:{})}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-xs font-medium text-[var(--muted)] dark:text-[var(--muted)]">
                {it.brandName || it.category}
                {it.color ? ` · ${it.color}` : ''}
              </p>
              <h3 className="flex items-start gap-1 text-sm font-semibold leading-snug"><span className="min-w-0 flex-1">{it.name}</span>{!detail&&<ChevronRightIcon size={16}/>}</h3>
            </Name>
            {it.priceCents !== null && (
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold">{formatMoney(it.priceCents, it.currency)}</p>
                <p className="text-[10px] text-[var(--muted)]">Recorded price</p>
                {it.originalPriceCents && it.originalPriceCents > it.priceCents && (
                  <p className="text-[11px] line-through opacity-50">
                    {formatMoney(it.originalPriceCents, it.currency)}
                  </p>
                )}
              </div>
            )}
            {detail&&it.stage==='watchlist'&&<CardMore title={shortPieceLabel(it)} disabled={busyKey!==null} actions={[
              {label:'Mark purchased',icon:<BagIcon size={19}/>,onSelect:()=>{setError(null);setPurchaseItemId(it.id)}},
              ...(it.productUrl?[{label:'Open retailer',icon:<ExternalLinkIcon size={19}/>,href:it.productUrl}]:[]),
            ]}/>}
          </div>

          {reason && <div className="rounded-xl bg-[var(--surface)] px-3 py-2 space-y-1 text-sm">
            <p className="font-semibold text-xs">Why this piece</p><p className="text-[var(--muted)]">{summary}{summary.length<reason.length?'…':''}</p>
            {summary.length<reason.length&&<details className="text-xs"><summary className="cursor-pointer text-[var(--muted)]">Full evaluation</summary><p className="mt-2 whitespace-pre-wrap">{reason}</p></details>}
          </div>}
          {linkedOutfits.length>0&&<p className="text-xs text-[var(--muted)]">{linkedOutfits.length-additionalPicks} potential {linkedOutfits.length-additionalPicks===1?'outfit':'outfits'} with no other watchlist purchases{additionalPicks>0?`; ${additionalPicks} also need other watchlist items`:''}. Suggestions, not confirmed outfits.</p>}

          {detail && <div className="space-y-1 text-xs text-[var(--muted)]">
            <p>{it.category}{it.sizeLabel?' · Size '+it.sizeLabel:''}{it.weatherMode?' · '+it.weatherMode+' weather':''}</p>
            {it.scenarioIds.length>0&&<p>{it.scenarioIds.map(id=>scenarioById.get(id)?.name).filter(Boolean).join(' · ')}</p>}
            {it.priceCents!=null&&<p>Recorded price · current price and stock not verified</p>}
          </div>}
          {detail && it.notes&&<p className="text-sm text-[var(--muted)] whitespace-pre-wrap">{it.notes}</p>}
          {detail && it.rejectionReasons.length>0&&<p className="text-xs text-[var(--muted)]">Passed: {it.rejectionReasons.join(', ')} {it.rejectReason}</p>}
          {it.stage==='watchlist' ? <CardActionBar change={<>
            <CardPrimaryAction label="Evaluate" icon={<SparklesIcon size={17}/>} disabled={busyKey!==null} onClick={()=>void startTask('judge_watchlist',it.id)}/>
            <CardIconAction label="Edit item" disabled={busyKey!==null} onClick={()=>editProduct(it,false,detail)}><PencilIcon size={20}/></CardIconAction>
          </>}>
            <CardIconAction label={isPassed?'Undo pass':'Pass on item'} pressed={isPassed||undefined} disabled={busyKey!==null}
              onClick={()=>isPassed?void patchItem(it.id,{decision:null,isRejected:false,rejectionReasons:[]},'undo'):setRejectingItem(it)}>
              {isPassed?<UndoIcon size={20}/>:<ThumbsDownIcon size={20}/>}
            </CardIconAction>
            {!isPassed&&<CardIconAction label={isLiked?'Unlock item':'Lock item to consider buying'} pressed={isLiked} disabled={busyKey!==null}
              onClick={()=>void patchItem(it.id,{decision:isLiked?null:'Liked'},'like')}>
              {isLiked?<LockIcon size={20}/>:<UnlockIcon size={20}/>}
            </CardIconAction>}
            <CardIconAction label={it.notes?'Edit comment':'Add comment'} disabled={busyKey!==null} onClick={()=>editProduct(it,true,detail)}><MessageIcon size={20}/></CardIconAction>
          </CardActionBar>:<button type="button" className="card-title-open text-sm font-semibold" onClick={()=>onSelectLinkedItem(it)}><span>{it.stage==='ordered'?'Ordered · Wardrobe':it.stage==='owned'?'In your wardrobe':'Archived · Wardrobe'}</span><ChevronRightIcon size={16}/></button>}

        </div>
      </article>
    );
  }

  const visibleInsights = insights.filter((g) => {
    if (insightFilter === 'open') return g.status === 'Open' || g.status === 'Accepted';
    if (insightFilter === 'closed') return g.status === 'Closed' || g.status === 'Rejected';
    return true;
  });

  visibleInsights.sort((a,b)=>({Accepted:0,Open:1,Closed:2,Rejected:3}[a.status]-{Accepted:0,Open:1,Closed:2,Rejected:3}[b.status]));
  const activeScenarios = scenarios.filter((s) => s.isActive);
  const ownedItems = items.filter((i) => i.stage === 'owned' && i.status === 'Kept');

  return (
    <div className="space-y-4">
      {/* 3 Sub-tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--surface-hover)] p-1 dark:bg-[#202024]">
        <button
          type="button"
          onClick={() => setSubTab('watchlist')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'watchlist'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Watchlist ({regularWatchlist.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('insights')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'insights'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Insights {openInsightsCount > 0 ? `(${openInsightsCount})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('discovery')}
          className={`h-10 rounded-xl text-xs font-semibold ${
            subTab === 'discovery'
              ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
              : 'opacity-70'
          }`}
        >
          Discovery ({discoveryItems.length})
        </button>
      </div>

      {notice&&<p role="status" className="text-sm text-[var(--positive)]">{notice}</p>}
      {error && (
        <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {/* WATCHLIST SUB-TAB */}
      {subTab === 'watchlist' && (
        <div className="space-y-3.5">
          {regularWatchlist.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center text-xs opacity-70 dark:border-[var(--border)] dark:bg-[var(--bg)]">
              No active watchlist items yet. Use + Item to save a product link.
            </div>
          ) : (
            <div className="product-grid">{regularWatchlist.map(it=>renderProductCard(it))}</div>
          )}
        </div>
      )}

      {/* INSIGHTS SUB-TAB */}
      {subTab === 'insights' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(['open', 'closed', 'all'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setInsightFilter(f)}
                  className={`h-9 rounded-full px-3 text-xs font-semibold capitalize ${
                    insightFilter === f
                      ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                      : 'border border-[var(--border)] bg-white dark:border-[var(--border)] dark:bg-[var(--bg)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAddingInsight((v) => !v)}
              className="h-9 rounded-full bg-[var(--ink)] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
            >
              + Add need
            </button>
          </div>

          {addingInsight && (
            <div className="space-y-2.5 rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]">
              <textarea
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                rows={2}
                placeholder="Wardrobe gap / problem..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <input
                value={solution}
                onChange={(e) => setSolution(e.target.value)}
                placeholder="Suggested solution (optional)"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={insScenarioId}
                  onChange={(e) => setInsScenarioId(e.target.value)}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
                >
                  <option value="">Any occasion</option>
                  {activeScenarios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={insCategory}
                  onChange={(e) => setInsCategory(e.target.value as GarmentCategory | '')}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
                >
                  <option value="">Any category</option>
                  {GARMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={insLayer}
                  onChange={(e) => setInsLayer(e.target.value as GarmentLayer | '')}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[var(--surface)]"
                >
                  <option value="">Any layer</option>
                  {GARMENT_LAYERS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={busyKey === 'new-insight'}
                onClick={createInsight}
                className="h-10 w-full rounded-xl bg-[var(--ink)] text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
              >
                Save need
              </button>
            </div>
          )}

          {visibleInsights.length===0&&<div className="empty-state">No needs in this view.</div>}
          {visibleInsights.map((g) => {
            const sc = g.scenarioId ? scenarioById.get(g.scenarioId) : null;
            const evidenceText = [g.problem,g.evidence].join(' ').toLowerCase();
            const namedElsewhere = sc && !evidenceText.includes(sc.name.toLowerCase()) ? scenarios.find(s=>s.id!==sc.id&&s.name.length>4&&evidenceText.includes(s.name.toLowerCase())) : undefined;
            const readableEvidence = g.evidence.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,id=>itemById.get(id)?shortPieceLabel(itemById.get(id)):'[linked record]').replace(/\brec[A-Za-z0-9]{14}\b/g,'[linked record]');
            return (
              <div
                key={g.id}
                className="space-y-2.5 rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        g.status === 'Accepted'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : g.status === 'Open'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {g.status}
                    </span>
                    {sc && (
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 dark:bg-[var(--border)]">
                        {scenarioGlyph(sc)} {sc.name}
                      </span>
                    )}
                    {g.category && (
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 dark:bg-[var(--border)]">
                        {g.category}
                      </span>
                    )}
                    {g.layer && g.layer!==g.category && (
                      <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 dark:bg-[var(--border)]">
                        {g.layer}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-sm font-semibold leading-snug">{g.problem}</p>
                {g.status!=='Closed'&&g.resolverItemIds.length>0&&<p className="text-xs text-[var(--muted)]">Linked pieces do not resolve this need until you choose Resolve.</p>}
                {namedElsewhere&&<p className="text-xs text-[var(--caution)]">Check occasion · evidence mentions {namedElsewhere.name}.</p>}
                <details><summary className="cursor-pointer text-xs text-[var(--muted)] font-semibold">Supporting evidence</summary><p className="mt-2 text-xs text-[var(--muted)] whitespace-pre-wrap">{readableEvidence || 'No supporting evidence recorded.'}</p></details>
                {g.solution && (
                  <p className="text-xs leading-relaxed text-[var(--muted)] dark:text-[var(--muted)]">
                    {g.solution}
                  </p>
                )}
                {g.resolverItemIds.length > 0 && (
                  <p className="text-[11px] opacity-70">
                    {g.status==='Closed'?'Resolved by':g.status==='Rejected'?'Previously linked':'Possible solution'}:{' '}
                    {g.resolverItemIds.map(id=>itemById.get(id)).filter((it):it is ItemRecord=>Boolean(it)).map(it=><button key={it.id} type="button" className="underline mr-2" onClick={()=>onSelectLinkedItem(it)}>{shortPieceLabel(it)}</button>)}
                  </p>
                )}
                <CardActionBar change={<>
                  <CardIconAction label="Edit occasion" disabled={busyKey!==null} onClick={()=>{setEditingInsightId(editingInsightId===g.id?null:g.id);setNewInsightScenario(g.scenarioId??'')}}><PencilIcon size={19}/></CardIconAction>
                  <CardIconAction label="Link possible solution" disabled={busyKey!==null} onClick={()=>setResolvingInsight(resolvingInsight?.id===g.id?null:g)}><PlusIcon size={19}/></CardIconAction>
                </>}>
                  {g.status==='Open'||g.status==='Accepted'?<CardPrimaryAction label={g.status==='Open'?'Accept':'Resolve'} icon={<CheckIcon size={17}/>} disabled={busyKey!==null} onClick={()=>void patchInsight(g.id,{status:g.status==='Open'?'Accepted':'Closed'})}/>:<CardPrimaryAction label="Reopen" icon={<UndoIcon size={17}/>} disabled={busyKey!==null} onClick={()=>void patchInsight(g.id,{status:'Open'})}/>}
                  <CardMore title="Wardrobe need" disabled={busyKey!==null} actions={[
                    ...(['Accepted','Closed','Rejected','Open'] as InsightStatus[]).filter(st=>st!==g.status&&st!==(g.status==='Open'?'Accepted':g.status==='Accepted'?'Closed':'Open')).map(st=>({label:st==='Accepted'?'Accept':st==='Closed'?'Resolve':st==='Rejected'?'Dismiss':'Reopen',icon:st==='Rejected'?<CloseIcon size={19}/>:st==='Open'?<UndoIcon size={19}/>:<CheckIcon size={19}/>,onSelect:()=>void patchInsight(g.id,{status:st})})),
                  ]}/>
                </CardActionBar>

                {editingInsightId===g.id&&<div className="toolbar"><Field label="Occasion"><select value={newInsightScenario} onChange={e=>setNewInsightScenario(e.target.value)}><option value="">Any occasion</option>{scenarios.filter(s=>s.isActive||s.id===g.scenarioId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><button type="button" className="ui-button" disabled={busyKey!==null} onClick={()=>patchInsight(g.id,{scenarioId:newInsightScenario||null,weatherBand:scenarioById.get(newInsightScenario)?.weatherBand??null})}>Save occasion</button></div>}
                {resolvingInsight?.id === g.id && (
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--border)] p-2 dark:border-[var(--line-strong)]">
                    <input aria-label="Search pieces to link" className="ui-button w-full" placeholder="Search pieces…" value={pieceSearch} onChange={e=>setPieceSearch(e.target.value)}/>
                    {ownedItems.filter(i=>`${i.brandName} ${i.name} ${i.shortName} ${i.color}`.toLowerCase().includes(pieceSearch.toLowerCase())).map((it) => {
                      const linked = g.resolverItemIds.includes(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            const next = linked
                              ? g.resolverItemIds.filter((x) => x !== it.id)
                              : [...g.resolverItemIds, it.id];
                            patchInsight(g.id, { resolverItemIds: next });
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs ${
                            linked ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]' : ''
                          }`}
                        >
                          <span className="truncate">{shortPieceLabel(it)}</span>
                          <span>{linked ? '✓' : '+'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* DISCOVERY SUB-TAB */}
      {subTab === 'discovery' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between rounded-3xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--bg)]">
            <div className="pr-3">
              <h3 className="text-sm font-semibold">Find new pieces</h3>
              <p className="text-xs opacity-70">
                Find pieces that fit your wardrobe needs and favorite brands.
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => startTask('discover_shopping')}
              className="h-10 shrink-0 rounded-2xl bg-[var(--ink)] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
            >
              Find pieces
            </button>
          </div>

          {discoveryItems.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center text-xs opacity-70 dark:border-[var(--border)] dark:bg-[var(--bg)]">
              No discovery picks yet. Tap Find pieces above to search live stores for your open gaps.
            </div>
          ) : (
            <div className="product-grid">{discoveryItems.map(it=>renderProductCard(it))}</div>
          )}
        </div>
      )}

      {rejectDialog}{purchaseDialog}
    </div>
  );
}

