'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { outfitMatchesWeather, scenarioGlyph } from './format';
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

  // Outfits filters
  const [scenarioFilter, setScenarioFilter] = useState<string>('all');
  const [weatherFilter, setWeatherFilter] = useState<'All' | 'Hot' | 'Cold'>('All');
  const [statusFilter, setStatusFilter] = useState<OutfitStatusFilter>('live');

  // Drill-down & Modals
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
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  const loadWardrobe = useCallback(async (uid?: string) => {
    try {
      const qs = uid ? `?userId=${encodeURIComponent(uid)}` : '';
      const res = await fetch(`/api/wardrobe${qs}`, { cache: 'no-store' });
      const json = (await res.json()) as WardrobePayload & { error?: string };
      if (!res.ok) throw new Error(json.error || `Failed to load wardrobe (${res.status})`);
      setData(json);
      setActiveUserId(json.activeUserId);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load wardrobe');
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
      if (!res.ok) throw new Error(json.error || 'Could not update outfit');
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
      if (!res.ok) throw new Error(json.error || 'Could not start agent run');
      flashToast('✨ Agent queued! Check Inbox → Agent Runs for live progress.');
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
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1D1D1F] border-t-transparent dark:border-white dark:border-t-transparent" />
        <p className="text-xs font-medium opacity-65">Loading family wardrobe...</p>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm font-semibold text-red-600">{loadError}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadWardrobe(activeUserId || undefined);
          }}
          className="h-11 rounded-2xl bg-[#1D1D1F] px-5 text-xs font-semibold text-white dark:bg-white dark:text-[#111113]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data || !activeMember) return null;

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col bg-[#FAFAF8] text-[#1D1D1F] dark:bg-[#111113] dark:text-[#F5F5F7]">
      {/* Minimal Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#ECEAE4] bg-[#FAFAF8]/92 px-4 pb-3 safe-pt backdrop-blur-md dark:border-[#242428] dark:bg-[#111113]/92">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="flex h-10 items-center gap-2 rounded-full border border-[#E8E6E1] bg-white pl-2 pr-3.5 text-xs font-semibold shadow-2xs transition active:scale-95 dark:border-[#27272A] dark:bg-[#18181B]"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1D1D1F] text-[11px] font-bold text-white dark:bg-white dark:text-[#111113]">
              {activeMember.displayName.slice(0, 1).toUpperCase()}
            </span>
            <span className="max-w-[110px] truncate">{activeMember.displayName}</span>
            <span className="text-[10px] opacity-55">▾</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              title="Quick Add"
              onClick={() => setShowAddItem(tab === 'wardrobe' ? 'owned' : 'watchlist')}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E8E6E1] bg-white text-lg font-medium transition active:scale-95 dark:border-[#27272A] dark:bg-[#18181B]"
            >
              +
            </button>
            <button
              type="button"
              title="Inbox & Managed Agents"
              onClick={() => setShowInbox(true)}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#E8E6E1] bg-white text-base transition active:scale-95 dark:border-[#27272A] dark:bg-[#18181B]"
            >
              <span>🔔</span>
              {openQuestionsCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {openQuestionsCount > 99 ? '99+' : openQuestionsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              title="Settings"
              onClick={() => setShowSettings(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E8E6E1] bg-white text-base transition active:scale-95 dark:border-[#27272A] dark:bg-[#18181B]"
            >
              ⚙️
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pb-28 pt-4">
        {tab === 'outfits' && (
          <div className="space-y-4">
            {/* Occasion Filter Strip */}
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setScenarioFilter('all')}
                className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold ${
                  scenarioFilter === 'all'
                    ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-[#111113]'
                    : 'border border-[#E8E6E1] bg-white dark:border-[#27272A] dark:bg-[#18181B]'
                }`}
              >
                All ({data.outfits.filter((o) => o.isLive).length})
              </button>
              {activeScenarios.map((sc) => {
                const count = data.outfits.filter((o) => o.isLive && o.scenarioId === sc.id).length;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setScenarioFilter(sc.id)}
                    className={`h-9 shrink-0 rounded-full px-3 text-xs font-medium ${
                      scenarioFilter === sc.id
                        ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-[#111113]'
                        : 'border border-[#E8E6E1] bg-white dark:border-[#27272A] dark:bg-[#18181B]'
                    }`}
                  >
                    {scenarioGlyph(sc)} {sc.name} ({count})
                  </button>
                );
              })}
            </div>

            {/* Compact Toolbar: Filter + AI Build + Manual */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowFilterSheet(true)}
                className="flex h-10 items-center gap-1.5 rounded-2xl border border-[#E8E6E1] bg-white px-3.5 text-xs font-semibold dark:border-[#27272A] dark:bg-[#18181B]"
              >
                <span>Filters</span>
                <span className="opacity-60">
                  · {statusFilter}
                  {weatherFilter !== 'All' ? ` · ${weatherFilter}` : ''}
                </span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    triggerAgent('build_outfits', {
                      scenarioId: scenarioFilter !== 'all' ? scenarioFilter : undefined,
                    })
                  }
                  className="flex h-10 items-center gap-1 rounded-2xl bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white active:scale-95 dark:bg-white dark:text-[#111113]"
                >
                  <span>✨</span>
                  <span>Build</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingOutfit('new')}
                  className="flex h-10 items-center justify-center rounded-2xl border border-[#E8E6E1] bg-white px-3 text-xs font-semibold active:scale-95 dark:border-[#27272A] dark:bg-[#18181B]"
                >
                  + Look
                </button>
              </div>
            </div>

            {/* Outfits Feed */}
            {visibleOutfits.length === 0 ? (
              <div className="rounded-3xl border border-[#E8E6E1] bg-white p-10 text-center space-y-3 dark:border-[#27272A] dark:bg-[#18181B]">
                <p className="text-sm font-medium opacity-75">No outfits match this filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setScenarioFilter('all');
                    setWeatherFilter('All');
                    setStatusFilter('live');
                  }}
                  className="h-10 rounded-xl border border-[#E8E6E1] px-4 text-xs font-semibold dark:border-[#3F3F46]"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="space-y-4">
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

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-40 w-[92%] max-w-md -translate-x-1/2 rounded-2xl bg-[#1D1D1F] px-4 py-3 text-center text-xs font-semibold text-white shadow-lg dark:bg-white dark:text-[#111113]">
          {toast}
        </div>
      )}

      {/* Fixed Native-Style Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#ECEAE4] bg-[#FAFAF8]/95 backdrop-blur-md safe-pb dark:border-[#242428] dark:bg-[#111113]/95"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-1 px-4 pt-2">
          {(
            [
              ['outfits', '✨', 'Outfits', 0],
              ['wardrobe', '👕', 'Wardrobe', 0],
              ['shopping', '🛍️', 'Shopping', openInsightsCount],
            ] as const
          ).map(([key, icon, label, badge]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key);
                  if (key !== 'wardrobe') setSelectedPiece(null);
                }}
                className={`relative flex h-12 flex-col items-center justify-center rounded-2xl transition ${
                  active
                    ? 'bg-[#EFECE6] text-[#1D1D1F] dark:bg-[#232327] dark:text-white'
                    : 'opacity-60 hover:opacity-90'
                }`}
              >
                <span className="text-base leading-none">{icon}</span>
                <span className="mt-1 text-[11px] font-semibold leading-none">{label}</span>
                {badge > 0 && (
                  <span className="absolute right-4 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[9px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Sheets */}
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
          title={`Reject Outfit #${rejectingOutfit.outfitNumber}`}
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
