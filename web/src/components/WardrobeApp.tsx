'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { outfitMatchesWeather } from './format';
import {
  BagIcon,
  BellIcon,
  ChevronDownIcon,
  FilterIcon,
  GridIcon,
  PlusIcon,
  SlidersIcon,
  SparklesIcon,
} from './Icons';
import { OutfitCard } from './OutfitCard';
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'outfits' | 'wardrobe' | 'shopping'>('outfits');

  const [scenarioFilter, setScenarioFilter] = useState<string>('all');
  const [weatherFilter, setWeatherFilter] = useState<'All' | 'Hot' | 'Cold'>('All');
  const [statusFilter, setStatusFilter] = useState<OutfitStatusFilter>('live');

  const [selectedPiece, setSelectedPiece] = useState<ItemRecord | null>(null);
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [showAddItem, setShowAddItem] = useState<'owned' | 'watchlist' | null>(null);
  const [editingOutfit, setEditingOutfit] = useState<OutfitRecord | 'new' | null>(null);
  const [rejectingOutfit, setRejectingOutfit] = useState<OutfitRecord | null>(null);
  const [showInbox, setShowInbox] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadWardrobe = useCallback(async (uid?: string) => {
    try {
      const qs = uid ? `?userId=${encodeURIComponent(uid)}` : '';
      const res = await fetch(`/api/wardrobe${qs}`, { cache: 'no-store' });
      const json = (await res.json()) as WardrobePayload & { error?: string };
      if (!res.ok) throw new Error(json.error || `Load failed (${res.status})`);
      setData(json);
      setActiveUserId(json.activeUserId);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Load failed');
    } finally {
      setLoading(false);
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
      setScenarioFilter('all');
      setSelectedPiece(null);
      setLoading(true);
      await loadWardrobe(uid);
    },
    [loadWardrobe],
  );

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
      if (scenarioFilter !== 'all' && o.scenarioId !== scenarioFilter) return false;
      if (!outfitMatchesWeather(o, itemById, weatherFilter)) return false;
      if (statusFilter === 'live') return o.isLive;
      if (statusFilter === 'locked') return o.isLocked && !o.isRejected;
      if (statusFilter === 'tentative') return o.isTentative && !o.isRejected;
      if (statusFilter === 'rejected') return o.isRejected;
      return true;
    });
  }, [data?.outfits, scenarioFilter, weatherFilter, statusFilter, itemById]);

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
      job: 'build_outfits' | 'judge_watchlist' | 'discover_shopping' | 'generate_tryon',
      extra: { scenarioId?: string; itemId?: string; outfitId?: string } = {},
    ) => {
      const res = await fetch('/api/agents/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: activeUserId,
          job,
          ...extra,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not start agent');
      flashToast('Queued in Inbox');
      await loadWardrobe(activeUserId);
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
      onGenerateTryon: async (o: OutfitRecord) => {
        await triggerAgent('generate_tryon', { outfitId: o.id });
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
  const liveCount = data.outfits.filter((o) => o.isLive).length;
  const ownedCount = data.items.filter((i) => i.stage === 'owned').length;
  const screenCount = tab === 'outfits' ? liveCount : tab === 'wardrobe' ? ownedCount : null;

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col bg-[var(--bg)] text-[var(--fg)]">
      {/* Minimal Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/92 px-4 pb-3 safe-pt backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)] hover:text-[var(--fg)]"
            >
              <span className="max-w-[140px] truncate">{activeMember.displayName}</span>
              <ChevronDownIcon size={13} />
            </button>
            <div className="flex items-baseline gap-2">
              <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">
                {screenTitle}
              </h1>
              {screenCount !== null && (
                <span className="tabular-nums text-[13px] text-[var(--muted)]">{screenCount}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Inbox"
              title="Inbox"
              onClick={() => setShowInbox(true)}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--fg)] transition hover:bg-[var(--surface)] active:scale-95"
            >
              <BellIcon size={18} />
              {openQuestionsCount > 0 && (
                <span className="tabular-nums absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-bold text-white">
                  {openQuestionsCount > 9 ? '9+' : openQuestionsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label="Settings"
              title="Settings"
              onClick={() => setShowSettings(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--fg)] transition hover:bg-[var(--surface)] active:scale-95"
            >
              <SlidersIcon size={18} />
            </button>
            <button
              type="button"
              aria-label="Add"
              title="Add"
              onClick={() => setShowAddItem(tab === 'wardrobe' ? 'owned' : 'watchlist')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm transition hover:bg-[var(--accent-hover)] active:scale-95"
            >
              <PlusIcon size={20} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pb-28 pt-4">
        {tab === 'outfits' && (
          <div className="space-y-4">
            {/* Horizontal Scenario Chips */}
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setScenarioFilter('all')}
                className={`tabular-nums h-9 shrink-0 rounded-full px-3.5 text-[12px] font-semibold transition ${
                  scenarioFilter === 'all'
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'border border-[var(--line-strong)] text-[var(--muted)]'
                }`}
              >
                All · {liveCount}
              </button>
              {activeScenarios.map((sc) => {
                const count = data.outfits.filter((o) => o.isLive && o.scenarioId === sc.id).length;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setScenarioFilter(sc.id)}
                    className={`tabular-nums h-9 shrink-0 rounded-full px-3.5 text-[12px] font-semibold transition ${
                      scenarioFilter === sc.id
                        ? 'bg-[var(--ink)] text-[var(--bg)]'
                        : 'border border-[var(--line-strong)] text-[var(--muted)]'
                    }`}
                  >
                    {sc.name} · {count}
                  </button>
                );
              })}
            </div>

            {/* Compact Action Row */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowFilterSheet(true)}
                className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3.5 text-[12px] font-semibold transition hover:bg-[var(--surface)]"
              >
                <FilterIcon size={14} />
                <span>{statusFilter}</span>
                {weatherFilter !== 'All' && (
                  <span className="text-[var(--muted)]">· {weatherFilter}</span>
                )}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    triggerAgent('build_outfits', {
                      scenarioId: scenarioFilter !== 'all' ? scenarioFilter : undefined,
                    })
                  }
                  className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 text-[12px] font-semibold text-[var(--bg)] active:scale-95"
                >
                  <SparklesIcon size={14} />
                  <span>Build</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingOutfit('new')}
                  className="flex h-9 items-center gap-1 rounded-full border border-[var(--line-strong)] px-3 text-[12px] font-semibold active:scale-95"
                >
                  <PlusIcon size={14} />
                  <span>Look</span>
                </button>
              </div>
            </div>

            {/* Outfits Feed */}
            {visibleOutfits.length === 0 ? (
              <div className="space-y-3 py-14 text-center">
                <p className="text-[13px] font-medium text-[var(--muted)]">No outfits</p>
                <button
                  type="button"
                  onClick={() => {
                    setScenarioFilter('all');
                    setWeatherFilter('All');
                    setStatusFilter('live');
                  }}
                  className="h-9 rounded-full border border-[var(--line-strong)] px-4 text-[12px] font-semibold"
                >
                  Reset
                </button>
              </div>
            ) : (
              <div className="space-y-7">
                {visibleOutfits.map((outfit) => (
                  <OutfitCard
                    key={outfit.id}
                    outfit={outfit}
                    scenario={scenarioById.get(outfit.scenarioId)}
                    itemById={itemById}
                    onSelectItem={(item) => {
                      setSelectedPiece(item);
                      setTab('wardrobe');
                    }}
                    {...outfitCardHandlers}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'wardrobe' && (
          <WardrobeTab
            userId={activeUserId}
            items={data.items}
            outfits={data.outfits}
            scenarios={data.scenarios}
            itemById={itemById}
            scenarioById={scenarioById}
            selectedItem={selectedPiece}
            onSelectItem={setSelectedPiece}
            onOpenAdd={() => setShowAddItem('owned')}
            onRefresh={() => loadWardrobe(activeUserId)}
            outfitCardHandlers={outfitCardHandlers}
          />
        )}

        {tab === 'shopping' && (
          <ShoppingTab
            userId={activeUserId}
            items={data.items}
            outfits={data.outfits}
            insights={data.insights}
            scenarios={data.scenarios}
            itemById={itemById}
            scenarioById={scenarioById}
            onOpenAddWatchlist={() => setShowAddItem('watchlist')}
            onRefresh={() => loadWardrobe(activeUserId)}
            onTriggerAgent={triggerAgent}
            outfitCardHandlers={outfitCardHandlers}
          />
        )}
      </main>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[var(--ink)] px-4 py-2 text-[12px] font-semibold text-[var(--bg)] shadow-lg">
          {toast}
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-md safe-pb"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-1 px-4 pt-1.5">
          {(
            [
              ['outfits', SparklesIcon, 'Outfits', 0],
              ['wardrobe', GridIcon, 'Wardrobe', 0],
              ['shopping', BagIcon, 'Shop', openInsightsCount],
            ] as const
          ).map(([key, Icon, label, badge]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key);
                  if (key !== 'wardrobe') setSelectedPiece(null);
                }}
                className={`relative flex h-12 flex-col items-center justify-center rounded-xl transition ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--fg)]'
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.1 : 1.75} />
                <span className="mt-1 text-[10px] font-semibold tracking-[0.01em]">{label}</span>
                {badge > 0 && (
                  <span className="tabular-nums absolute right-[28%] top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Sheets & Modals */}
      {showFilterSheet && (
        <FilterSheet
          weather={weatherFilter}
          status={statusFilter}
          onChangeWeather={setWeatherFilter}
          onChangeStatus={setStatusFilter}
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
  );
}
