'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { outfitMatchesWeather } from './format';
import {
  BagIcon,
  BellIcon,
  ChevronDownIcon,
  FilterIcon,
  GridIcon,
  PlusIcon,
  SettingsGearIcon,
  SparklesIcon,
} from './Icons';
import { GalleryNavigationContext, OutfitGallery } from './OutfitGallery';
import { Explore } from './Explore';
import { activitySummary, runIsActive, statusLabel, outfitAccuracyFlags } from './ui-model';
import { SettingsModal } from './SettingsModal';
import {
  AddItemSheet,
  FilterSheet,
  InboxAgentsSheet,
  OutfitEditorSheet,
  RejectionSheet,
  type OutfitStatusFilter,
} from './Sheets';
import { ShoppingTab } from './ShoppingTab';
import type { ItemRecord, OutfitRecord, RejectionReason, WardrobePayload } from './types';
import { WardrobeTab } from './WardrobeTab';

export function WardrobeApp({ onSignOut }: { onSignOut: () => void }) {
  const [data, setData] = useState<WardrobePayload | null>(null);
  const [activeUserId, setActiveUserId] = useState<string>('');
  const galleryNavigation=useMemo(()=>new Map(),[activeUserId]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'outfits' | 'wardrobe' | 'shopping'>('outfits');

  const [scenarioFilter, setScenarioFilter] = useState<string>('all');
  const [weatherFilter, setWeatherFilter] = useState<'All' | 'Hot' | 'Cold'>('All');
  const [accuracyOnly,setAccuracyOnly]=useState(false);
  const [statusFilter, setStatusFilter] = useState<OutfitStatusFilter>('live');

  const [exploring, setExploring] = useState(false);
  const [compact, setCompact] = useState(false);
  const [selectedWatchlist, setSelectedWatchlist] = useState<ItemRecord | null>(null);
  const [watchlistScenarioId, setWatchlistScenarioId] = useState<string | null>(null);
  const [showProfiles, setShowProfiles] = useState(false);
  const [inboxTab, setInboxTab] = useState<'questions' | 'agents' | undefined>();
  const [showGenerate, setShowGenerate] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const currentUser = useRef('');
  const requestVersion = useRef(0);
  const pendingJobs = useRef(new Set<string>());
  const [selectedPiece, setSelectedPiece] = useState<ItemRecord | null>(null);
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [showAddItem, setShowAddItem] = useState<'owned' | 'watchlist' | null>(null);
  const [editingOutfit, setEditingOutfit] = useState<OutfitRecord | 'new' | null>(null);
  const [rejectingOutfit, setRejectingOutfit] = useState<OutfitRecord | null>(null);
  const [showInbox, setShowInbox] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  type View = {tab: typeof tab; piece: ItemRecord|null; watch: ItemRecord|null; scope: string|null; exploring: boolean; scroll: number};
  const backStack = useRef<View[]>([]);
  const tabScroll = useRef<Record<string,number>>({});
  const scrollTarget = useRef<number|null>(null);
  const [backLabel,setBackLabel] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadWardrobe = useCallback(async (uid?: string) => {
    if (uid && currentUser.current && uid !== currentUser.current) return;
    const version = ++requestVersion.current;
    try {
      const qs = uid ? `?userId=${encodeURIComponent(uid)}` : '';
      const res = await fetch(`/api/wardrobe${qs}`, { cache: 'no-store' });
      const json = (await res.json()) as WardrobePayload & { error?: string };
      if (!res.ok) throw new Error(json.error || `Load failed (${res.status})`);
      if (version !== requestVersion.current) return;
      currentUser.current = json.activeUserId;
      setData(json);
      setActiveUserId(json.activeUserId);
      setLoadError(null);
    } catch (err) {
      if (version === requestVersion.current) setLoadError(err instanceof Error ? err.message : 'Load failed');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const savedUser =
      typeof window !== 'undefined' ? window.localStorage.getItem('shopforme:userId') ?? '' : '';
    loadWardrobe(savedUser || undefined);

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, [loadWardrobe]);

  const handleSwitchMember = useCallback(
    async (uid: string) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('shopforme:userId', uid);
      }
      currentUser.current = uid;
      setActiveUserId(uid);
      setData(null);
      setScenarioFilter('all');
      setWeatherFilter('All');
      setStatusFilter('live');setAccuracyOnly(false);
      setSelectedPiece(null);
      setSelectedWatchlist(null);
      setWatchlistScenarioId(null);
      setExploring(false);
      setShowProfiles(false);
      setTab('outfits');
      backStack.current=[];tabScroll.current={};scrollTarget.current=0;setBackLabel('');
      setLoading(true);
      await loadWardrobe(uid);
    },
    [loadWardrobe],
  );

  const activeRuns = (data?.agentRuns ?? []).filter(runIsActive);
  const hasActiveRuns = activeRuns.length > 0;
  useEffect(() => {
    if (!activeUserId || (!hasActiveRuns && !showInbox)) return;
    const timer = window.setInterval(() => { if (!document.hidden) void loadWardrobe(activeUserId); }, 8000);
    return () => window.clearInterval(timer);
  }, [activeUserId, hasActiveRuns, showInbox, loadWardrobe]);
  useEffect(() => {
    if(scrollTarget.current!==null){const y=scrollTarget.current;scrollTarget.current=null;requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'instant'}));}
  }, [tab, exploring, selectedPiece?.id, selectedWatchlist?.id]);
  const captureView = ():View => ({tab,piece:selectedPiece,watch:selectedWatchlist,scope:watchlistScenarioId,exploring,scroll:window.scrollY});
  const labelFor = (v:View) => v.tab==='outfits'?(v.exploring?'Explore':'Outfits'):v.tab==='shopping'?(v.watch?'Product':'Shopping'):(v.piece?'Piece':'Wardrobe');
  const openItem = (item: ItemRecord, scope?: string) => {
    if((tab==='shopping'&&item.stage==='watchlist'&&selectedWatchlist?.id===item.id)||(tab==='wardrobe'&&selectedPiece?.id===item.id)) return;
    const prev=captureView();backStack.current.push(prev);setBackLabel(labelFor(prev));scrollTarget.current=0;
    if(item.stage==='watchlist'){setSelectedWatchlist(item);setSelectedPiece(null);setWatchlistScenarioId(scope??null);setTab('shopping');}
    else{setSelectedPiece(item);setSelectedWatchlist(null);setWatchlistScenarioId(null);setTab('wardrobe');}
  };
  const goBack = () => {
    const prev=backStack.current.pop();
    if(!prev){setSelectedPiece(null);setSelectedWatchlist(null);setWatchlistScenarioId(null);scrollTarget.current=0;return;}
    scrollTarget.current=prev.scroll;setSelectedPiece(prev.piece);setSelectedWatchlist(prev.watch);setWatchlistScenarioId(prev.scope);
    setTab(prev.tab);setExploring(prev.exploring);
    setBackLabel(backStack.current.length?labelFor(backStack.current[backStack.current.length-1]):'');
  };
  const navigate = (next: typeof tab) => {
    if(tab===next&&!selectedPiece&&!selectedWatchlist&&!exploring)return;
    tabScroll.current[tab]=window.scrollY;backStack.current=[];setBackLabel('');scrollTarget.current=tabScroll.current[next]??0;
    setTab(next);setSelectedPiece(null);setSelectedWatchlist(null);setWatchlistScenarioId(null);setExploring(false);
  };
  const openInbox = (mode?: 'questions'|'agents') => {setInboxTab(mode);setShowInbox(true);};
  const resetFilters = () => {setAccuracyOnly(false);setScenarioFilter('all');setWeatherFilter('All');setStatusFilter('live');};

  const itemById = useMemo(
    () => new Map((data?.items ?? []).map((i) => [i.id, i])),
    [data?.items],
  );
  const scenarioById = useMemo(
    () => new Map((data?.scenarios ?? []).map((s) => [s.id, s])),
    [data?.scenarios],
  );

  const activeMember = useMemo(
    () => data?.members.find((m) => m.id === activeUserId) ?? data?.members[0] ?? null,
    [data?.members, activeUserId],
  );

  const activeScenarios = useMemo(
    () => (data?.scenarios ?? []).filter((s) => s.isActive),
    [data?.scenarios],
  );

  const visibleOutfits = useMemo(() => {
    const list = data?.outfits ?? [];
    return list.filter((o) => {
      // Section B: looks containing any watchlist item appear ONLY in that watchlist item's detail view
      if (o.isTentative) return false;
      // Returned / retired / broken outfits are never valid and must not appear on the Outfits page
      if (o.isRetired || o.isBroken) return false;
      if (scenarioFilter !== 'all' && o.scenarioId !== scenarioFilter) return false;
      if (!outfitMatchesWeather(o, itemById, weatherFilter)) return false;
      if (accuracyOnly && !outfitAccuracyFlags(o, itemById).length) return false;
      if (statusFilter === 'live') return o.isLive;
      if (statusFilter === 'locked') return o.isLocked && o.isLive;
      if (statusFilter === 'rejected') return o.isRejected;
      return true;
    });
  }, [data?.outfits, scenarioFilter, weatherFilter, statusFilter, itemById, accuracyOnly]);

  const openQuestionsCount = useMemo(
    () => (data?.questions ?? []).filter((q) => q.status === 'open').length,
    [data?.questions],
  );

  const openInsightsCount = useMemo(
    () => (data?.insights ?? []).filter((g) => g.status === 'Open' || g.status === 'Accepted').length,
    [data?.insights],
  );

  const patchOutfit = useCallback(
    async (id: string, body: Record<string, unknown>) => {
      const res = await fetch(`/api/outfits/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Update failed');
      await loadWardrobe(activeUserId);
    },
    [activeUserId, loadWardrobe],
  );

  const triggerAgent = useCallback(
    async (
      job: 'build_outfits' | 'judge_watchlist' | 'discover_shopping' | 'generate_tryon' | 'check_connection',
      extra: {
        scenarioId?: string;
        itemId?: string;
        outfitId?: string;
        fixNote?: string;
        fixTags?: string[];
        parentMediaAssetId?: string;
      } = {},
    ) => {
      const key = JSON.stringify([activeUserId, job, extra.scenarioId, extra.itemId, extra.outfitId]);
      if (pendingJobs.current.has(key)) return;
      pendingJobs.current.add(key);
      try {
        const res = await fetch('/api/agents/trigger', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: activeUserId, job, ...extra }),
        });
        const json = (await res.json()) as { error?: string; alreadyQueued?: boolean };
        if (!res.ok) throw new Error(json.error || 'Could not start task');
        flashToast(json.alreadyQueued?'Task already queued · check Activity':'Task queued · check Activity');
        await loadWardrobe(activeUserId);
      } finally {
        pendingJobs.current.delete(key);
      }
    },
    [activeUserId, flashToast, loadWardrobe],
  );

  const outfitCardHandlers = useMemo(
    () => ({
      onToggleLock: async (o: OutfitRecord) => {
        await patchOutfit(o.id, { isLocked: !o.isLocked });
      },
      onOpenReject: (o: OutfitRecord) => setRejectingOutfit(o),
      onUndoReject: async (o: OutfitRecord) => {
        await patchOutfit(o.id, { isRejected: false, rejectionReasons: [] });
      },
      onSaveNote: async (o: OutfitRecord, note: string) => {
        await patchOutfit(o.id, { rejectReason: note });
      },
      onEdit: (o: OutfitRecord) => setEditingOutfit(o),
      onGenerateTryon: async (o: OutfitRecord, fix?: { fixNote?: string; fixTags?: string[]; parentMediaAssetId?: string }) => {
        await triggerAgent('generate_tryon', { outfitId: o.id, ...(fix ?? {}) });
      },
    }),
    [patchOutfit, triggerAgent],
  );

  if (loading && !data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-[13px] font-medium text-[var(--caution)]">{loadError}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadWardrobe(activeUserId || undefined);
          }}
          className="h-10 rounded-full bg-[var(--ink)] px-5 text-[13px] font-semibold text-[var(--bg)]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data || !activeMember) return null;

  const screenTitle = tab === 'outfits' ? 'Outfits' : tab === 'wardrobe' ? 'Wardrobe' : 'Shop';
  const latestRun = data.agentRuns[0];
  const activityRun = activeRuns[0] ?? latestRun;
  const activity = activitySummary(data.agentRuns);
  const activityText = [activity.queued ? `${activity.queued} queued` : '', activity.running ? `${activity.running} running` : '', activity.delayed ? `${activity.delayed} delayed` : ''].filter(Boolean).join(' · ');
  const statusNames: Record<OutfitStatusFilter,string> = {live:'Active',locked:'Locked',tentative:'Watchlist outfits',rejected:'Rejected',all:'All statuses'};
  const accuracyCount=data.outfits.filter(o=>o.isLive&&outfitAccuracyFlags(o,itemById).length>0).length;
  const filtersChanged = accuracyOnly || scenarioFilter !== 'all' || weatherFilter !== 'All' || statusFilter !== 'live';
  return (
    <GalleryNavigationContext.Provider value={galleryNavigation}>
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="min-w-0">
            <div className="relative">
              <button type="button" aria-expanded={showProfiles} onClick={()=>setShowProfiles(v=>!v)} className="flex items-center gap-1 text-xs text-[var(--muted)] font-semibold">{activeMember.displayName}<ChevronDownIcon size={13}/></button>
              {showProfiles && <div className="absolute left-0 top-7 z-40 min-w-48 ui-panel shadow-xl space-y-1">
                {data.members.filter(m=>m.isActive).map(m=><button type="button" key={m.id} className="flex w-full justify-between rounded-lg p-2 text-sm hover:bg-[var(--surface)]" onClick={()=>m.id===activeUserId?setShowProfiles(false):void handleSwitchMember(m.id)}>{m.displayName}{m.id===activeUserId?'✓':''}</button>)}
                <button type="button" className="w-full text-left p-2 text-xs text-[var(--muted)]" onClick={()=>{setShowProfiles(false);setShowSettings(true)}}>Manage family</button>
              </div>}
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.04em]">{screenTitle}</h1>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Inbox" title="Inbox" onClick={()=>openInbox()} className="ui-button ui-icon relative"><BellIcon size={18}/>{openQuestionsCount>0&&<span className="absolute -top-1 -right-1 rounded-full bg-[var(--accent)] px-1.5 text-[10px] text-white">{openQuestionsCount}</span>}</button>
            <button type="button" aria-label="Settings" title="Settings" onClick={()=>setShowSettings(true)} className="ui-button ui-icon"><SettingsGearIcon size={18}/></button>
            <button type="button" className="ui-button ui-primary" onClick={()=>tab==='outfits'?setEditingOutfit('new'):setShowAddItem(tab==='wardrobe'?'owned':'watchlist')}><PlusIcon size={16}/><span>{tab==='outfits'?'Outfit':tab==='wardrobe'?'Piece':'Item'}</span></button>
          </div>
        </div>
      </header>
      <main className="app-main space-y-5">
        {loadError && <div className="activity-strip" role="alert"><span>Could not refresh: {loadError}</span><button type="button" className="ui-button" onClick={()=>loadWardrobe(activeUserId)}>Retry</button></div>}
        {activityRun && (activeRuns.length>0 || activityRun.status==='failed' || activityRun.status==='partial') && <button type="button" className="task-indicator" onClick={()=>openInbox('agents')}><span>{activityText || statusLabel(activityRun.status)}</span><span>Activity →</span></button>}
        {exploring && <div hidden={tab!=='outfits'}><Explore scenarios={activeScenarios} outfits={data.outfits} items={data.items} itemById={itemById} scenarioById={scenarioById} handlers={outfitCardHandlers} onClose={()=>{scrollTarget.current=0;setExploring(false)}} onSelectItem={openItem} onOpenWatchlist={openItem}/></div>}
        {!exploring && <div hidden={tab!=='outfits'} className="space-y-5">
            <div className="toolbar outfit-tools">
              <button type="button" className="ui-button" onClick={()=>setShowFilterSheet(true)}><FilterIcon size={16}/>Filters{filtersChanged?' •':''}</button>
              <button type="button" aria-label="Grid view" aria-pressed={compact} className="ui-chip" onClick={()=>setCompact(v=>!v)}><GridIcon size={16}/>Grid</button>
              <button type="button" className="ui-button" onClick={()=>{scrollTarget.current=0;setExploring(true)}}>Explore →</button>
              <button type="button" aria-label="Generate outfits" className="ui-button ui-primary ml-auto" onClick={()=>{setGenerateError(null);setShowGenerate(true)}}><SparklesIcon size={16}/><span className="generate-label">Generate</span></button>
            </div>
            {(accuracyCount>0||accuracyOnly)&&<button type="button" className="ui-chip" aria-pressed={accuracyOnly} onClick={()=>{setAccuracyOnly(v=>!v);setStatusFilter('live');setScenarioFilter('all');setWeatherFilter('All')}}>Review outfit accuracy · {accuracyCount}</button>}
            <div className="occasion-toolbar">
              <button type="button" className="ui-chip" aria-pressed={scenarioFilter==='all'} onClick={()=>setScenarioFilter('all')}>All occasions</button>
              {activeScenarios.map(sc=><button key={sc.id} type="button" className="ui-chip" aria-pressed={scenarioFilter===sc.id} onClick={()=>setScenarioFilter(sc.id)}>{sc.name}</button>)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[var(--muted)]"><strong className="text-[var(--fg)]">{visibleOutfits.length} outfits</strong> · {statusNames[statusFilter]}{weatherFilter!=='All'?' · '+weatherFilter:''}</p>{filtersChanged&&<button type="button" className="text-xs underline" onClick={resetFilters}>Reset filters</button>}</div>
            {visibleOutfits.length===0?<div className="empty-state">No outfits match these filters.<div className="mt-3"><button type="button" className="ui-button" onClick={resetFilters}>Show active outfits</button></div></div>:<OutfitGallery key={`${scenarioFilter}:${weatherFilter}:${statusFilter}:${accuracyOnly}:${compact}`} outfits={visibleOutfits} itemById={itemById} scenarioById={scenarioById} handlers={outfitCardHandlers} onSelectItem={openItem} compact={compact} reviewingAccuracy={accuracyOnly}/>}
          </div>}
        {<div hidden={tab!=='wardrobe'}><WardrobeTab key={activeUserId} userId={activeUserId} items={data.items} outfits={data.outfits} scenarios={data.scenarios} itemById={itemById} scenarioById={scenarioById} selectedItem={selectedPiece} onSelectItem={it=>it?openItem(it):goBack()} backLabel={backLabel||'Wardrobe'} onOpenAdd={()=>setShowAddItem('owned')} onRefresh={()=>loadWardrobe(activeUserId)} outfitCardHandlers={outfitCardHandlers}/></div>}
        {<div hidden={tab!=='shopping'}><ShoppingTab key={activeUserId} userId={activeUserId} items={data.items} outfits={data.outfits} insights={data.insights} scenarios={data.scenarios} itemById={itemById} scenarioById={scenarioById} selectedWatchlist={selectedWatchlist} onSelectWatchlist={it=>it?openItem(it):goBack()} backLabel={backLabel||'Shopping'} watchlistScenarioId={watchlistScenarioId} onSelectLinkedItem={openItem} onBackFromExplore={goBack} onOpenAddWatchlist={()=>setShowAddItem('watchlist')} onRefresh={()=>loadWardrobe(activeUserId)} onTriggerAgent={triggerAgent} outfitCardHandlers={outfitCardHandlers}/></div>}
      </main>
      {toast && <div role="status" className="fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-[var(--ink)] px-4 py-3 text-sm font-semibold text-[var(--bg)] shadow-lg">{toast}</div>}
      <nav aria-label="Primary navigation" className="app-nav">
        <div className="nav-brand">ShopForMe</div>
        <div className="app-nav-inner">{([['outfits',SparklesIcon,'Outfits',0],['wardrobe',GridIcon,'Wardrobe',0],['shopping',BagIcon,'Shop',openInsightsCount]] as const).map(([key,Icon,label,badge])=><button key={key} type="button" aria-current={tab===key?'page':undefined} onClick={()=>navigate(key)}><Icon size={22}/><span>{label}</span>{badge>0&&<span className="rounded-full bg-[var(--accent)] px-1.5 text-[10px] text-white">{badge}</span>}</button>)}</div>
      </nav>
      {showGenerate && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={()=>!generating&&setShowGenerate(false)}><section role="dialog" aria-modal="true" aria-label="Generate outfits" className="ui-panel w-full max-w-md space-y-4 shadow-xl" onClick={e=>e.stopPropagation()}>
        <h2 className="text-xl font-semibold">Generate outfits</h2><p className="text-sm text-[var(--muted)]">Create outfit suggestions for {scenarioFilter==='all'?'all occasions':scenarioById.get(scenarioFilter)?.name??'this occasion'}. Track progress in Activity.</p>
        {generateError&&<p role="alert" className="text-sm text-[var(--caution)]">{generateError}</p>}
        <div className="toolbar justify-end"><button type="button" className="ui-button" disabled={generating} onClick={()=>setShowGenerate(false)}>Cancel</button><button type="button" className="ui-button ui-primary" disabled={generating} onClick={async()=>{setGenerating(true);setGenerateError(null);try{await triggerAgent('build_outfits',{scenarioId:scenarioFilter==='all'?undefined:scenarioFilter});setShowGenerate(false)}catch(e){setGenerateError(e instanceof Error?e.message:'Could not start task')}finally{setGenerating(false)}}}>{generating?'Starting…':'Generate'}</button></div>
      </section></div>}
      {/* Sheets & Modals */}
      {showFilterSheet && (
        <FilterSheet
          scenarios={activeScenarios}
          scenario={scenarioFilter}
          weather={weatherFilter}
          status={statusFilter}
          onChangeScenario={setScenarioFilter}
          onChangeWeather={setWeatherFilter}
          onChangeStatus={setStatusFilter}
          onClearAll={() => {
            setScenarioFilter('all');
            setWeatherFilter('All');
            setStatusFilter('live');
          }}
          onClose={() => setShowFilterSheet(false)}
        />
      )}

      {showAddItem && (
        <AddItemSheet
          userId={activeUserId}
          defaultStage={showAddItem}
          scenarios={data.scenarios}
          onClose={() => setShowAddItem(null)}
          onSaved={() => loadWardrobe(activeUserId)}
        />
      )}

      {editingOutfit && (
        <OutfitEditorSheet
          userId={activeUserId}
          scenarios={data.scenarios}
          items={data.items}
          existing={editingOutfit === 'new' ? null : editingOutfit}
          onClose={() => setEditingOutfit(null)}
          onSaved={() => loadWardrobe(activeUserId)}
        />
      )}

      {rejectingOutfit && (
        <RejectionSheet
          title={`Reject #${rejectingOutfit.outfitNumber}`}
          initialReasons={rejectingOutfit.rejectionReasons}
          initialNote={rejectingOutfit.rejectReason}
          onClose={() => setRejectingOutfit(null)}
          onConfirm={async (reasons: RejectionReason[], note: string) => {
            await patchOutfit(rejectingOutfit.id, {
              isRejected: true,
              rejectionReasons: reasons,
              rejectReason: note,
            });
          }}
        />
      )}

      {showInbox && (
        <InboxAgentsSheet
          userId={activeUserId}
          questions={data.questions}
          agentRuns={data.agentRuns}
          initialTab={inboxTab}
          onClose={() => setShowInbox(false)}
          onRefresh={() => loadWardrobe(activeUserId)}
          onTriggerAgent={triggerAgent}
        />
      )}

      {showSettings && (
        <SettingsModal
          authEmail={data.authEmail}
          members={data.members}
          activeMember={activeMember}
          scenarios={data.scenarios}
          onSelectMember={(uid) => {
            setShowSettings(false);
            handleSwitchMember(uid);
          }}
          onClose={() => setShowSettings(false)}
          onRefresh={() => loadWardrobe(activeUserId)}
          onSignOut={onSignOut}
        />
      )}
    </div>
    </GalleryNavigationContext.Provider>
  );
}

