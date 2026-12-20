'use client';

import { useState } from 'react';
import { normalizeTryonMode } from './ui-model';
import { mediaUrl, scenarioGlyph, uploadMediaFile } from './format';
import {
  GARMENT_CATEGORIES,
  type GarmentCategory,
  type MemberRecord,
  type ScenarioRecord,
  type ScenarioWeatherBand,
} from './types';

export function SettingsModal({
  authEmail,
  members,
  activeMember,
  scenarios,
  onSelectMember,
  onClose,
  onRefresh,
  onSignOut,
}: {
  authEmail: string;
  members: MemberRecord[];
  activeMember: MemberRecord;
  scenarios: ScenarioRecord[];
  onSelectMember: (id: string) => void;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [section, setSection] = useState<'profile' | 'scenarios' | 'preferences' | 'photos'>('profile');
  const [repeatCapOverall, setRepeatCapOverall] = useState(activeMember.repeatCapOverall);
  const [exemptCats, setExemptCats] = useState<GarmentCategory[]>(activeMember.repeatExemptCats);
  const [tryonMode, setTryonMode] = useState<string>(normalizeTryonMode(activeMember.tryonMode));
  const [homeLocation, setHomeLocation] = useState(activeMember.homeLocation || '');
  const [defaultCurrency, setDefaultCurrency] = useState(activeMember.defaultCurrency || 'USD');

  // Add member
  const [archiveConfirm,setArchiveConfirm]=useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  // Add scenario
  const [newScName, setNewScName] = useState('');
  const [newScWeather, setNewScWeather] = useState<ScenarioWeatherBand>('Both');
  const [newScTarget, setNewScTarget] = useState(15);
  const [newScCap, setNewScCap] = useState(3);
  const [newScBrief, setNewScBrief] = useState('');

  // Simple JSON-backed rows for sizes, brands, budgets
  const [newBrand, setNewBrand] = useState('');
  const [newSizeCat, setNewSizeCat] = useState('');
  const [newSizeVal, setNewSizeVal] = useState('');
  const [newBudgetCat, setNewBudgetCat] = useState('');
  const [newBudgetMax, setNewBudgetMax] = useState('');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveMemberSettings(patch: Record<string, unknown>, successText = 'Settings saved!') {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/users/${activeMember.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update settings');
      await onRefresh();
      setMsg(successText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember() {
    if (!newMemberName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: newMemberName.trim() }),
      });
      const json = (await res.json()) as { user?: { id: string }; error?: string };
      if (!res.ok || !json.user) throw new Error(json.error || 'Could not add member');
      setNewMemberName('');
      await onRefresh();
      onSelectMember(json.user.id);
      setMsg('Family member added!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add member');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddScenario() {
    if (!newScName.trim()) {setError('Enter an occasion name.');return;}
    if(!Number.isInteger(newScTarget)||newScTarget<1||newScTarget>200||!Number.isInteger(newScCap)||newScCap<1||newScCap>50){setError('Target must be 1–200 and repeat cap must be 1–50.');return;}
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/scenarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: activeMember.id,
          name: newScName.trim(),
          weatherBand: newScWeather,
          targetOutfits: newScTarget,
          repeatCap: newScCap,
          brief: newScBrief.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not add scenario');
      setNewScName('');
      setNewScBrief('');
      await onRefresh();
      setMsg('Scenario added!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add scenario');
    } finally {
      setBusy(false);
    }
  }

  async function toggleScenarioActive(sc: ScenarioRecord) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/scenarios/${sc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !sc.isActive }),
      });
      if (!res.ok) throw new Error('Could not update scenario');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadRefPhoto(file: File) {
    setBusy(true);
    setError(null);
    try {
      await uploadMediaFile(
        file,
        'user_reference',
        activeMember.id,
        activeMember.id,
        activeMember.referenceMedia.length === 0,
      );
      await onRefresh();
      setMsg('Reference photo uploaded privately to Cloudflare R2!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[var(--bg)] shadow-2xl sm:rounded-3xl dark:bg-[#161618]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5 dark:border-[var(--border)]">
          <div>
            <h2 className="text-base font-semibold">Family & Settings</h2>
            <p className="text-[11px] opacity-60">{authEmail}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-full text-lg opacity-70 hover:bg-black/5 dark:hover:bg-white/10"
          >
            ✕
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4 safe-pb">
          {members.some(m=>!m.isActive)&&<details className="ui-panel text-xs"><summary>Archived profiles</summary>{members.filter(m=>!m.isActive).map(m=><div key={m.id} className="toolbar justify-between mt-2"><span>{m.displayName}</span><button type="button" className="ui-button" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{const r=await fetch('/api/users/'+m.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({isActive:true})});if(!r.ok)throw new Error('Could not restore profile');await onRefresh();setMsg('Profile restored')}catch(e){setError(e instanceof Error?e.message:'Restore failed')}finally{setBusy(false)}}}>Restore</button></div>)}</details>}

          {/* Family Member Switcher */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
              Active Wardrobe Profile
            </p>
            <div className="flex flex-wrap gap-2">
              {members.filter(m=>m.isActive).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMember(m.id)}
                  className={`h-10 rounded-full px-4 text-xs font-semibold transition ${
                    m.id === activeMember.id
                      ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                      : 'border border-[var(--border)] bg-white dark:border-[var(--line-strong)] dark:bg-[var(--surface)]'
                  }`}
                >
                  {m.displayName}
                </button>
              ))}
            </div>
          </div>

          {/* Section Pills */}
          <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[var(--surface-hover)] p-1 dark:bg-[var(--border)]">
            {(
              [
                ['profile', 'Caps'],
                ['scenarios', 'Occasions'],
                ['preferences', 'Sizes/Brands'],
                ['photos', `Ref (${activeMember.referenceMedia.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSection(k)}
                className={`h-9 rounded-xl text-[11px] font-semibold ${
                  section === k
                    ? 'bg-white text-[var(--ink)] shadow-xs dark:bg-[var(--bg)] dark:text-white'
                    : 'opacity-70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {msg && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{msg}</p>}
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

          {/* CAPS & PROFILE */}
          {section === 'profile' && (
            <div className="space-y-4">
              <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="opacity-70">Overall Repeat Cap</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={repeatCapOverall}
                      onChange={(e) => setRepeatCapOverall(Number(e.target.value))}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[#161618]"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="opacity-70">Currency</span>
                    <input
                      maxLength={3}
                      value={defaultCurrency}
                      onChange={(e) => setDefaultCurrency(e.target.value.toUpperCase())}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[#161618]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="opacity-70">AI Try-On Mode</span>
                    <select
                      value={tryonMode}
                      onChange={(e) => setTryonMode(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[#161618]"
                    >
                      <option value="on_demand">On Demand</option>
                      <option value="auto">Auto</option>
                      <option value="off">Off</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="opacity-70">Home Location</span>
                    <input
                      value={homeLocation}
                      onChange={(e) => setHomeLocation(e.target.value)}
                      placeholder="City / Climate"
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm dark:border-[var(--line-strong)] dark:bg-[#161618]"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs opacity-70">Repeat-Exempt Categories</p>
                  <div className="flex flex-wrap gap-1.5">
                    {GARMENT_CATEGORIES.map((cat) => {
                      const on = exemptCats.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setExemptCats((prev) =>
                              on ? prev.filter((c) => c !== cat) : [...prev, cat],
                            )
                          }
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                            on
                              ? 'bg-[var(--ink)] text-white dark:bg-white dark:text-[var(--bg)]'
                              : 'border border-[var(--border)] dark:border-[var(--line-strong)]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!Number.isInteger(repeatCapOverall) || repeatCapOverall < 1 || repeatCapOverall > 30) {setError('Overall repeat cap must be between 1 and 30.');return;}
                    if (!/^[A-Z]{3}$/.test(defaultCurrency)) {setError('Enter a three-letter currency code.');return;}
                    return saveMemberSettings({
                      repeatCapOverall,
                      repeatExemptCats: exemptCats,
                      tryonMode,
                      homeLocation,
                      defaultCurrency,
                    })
                  }}
                  className="h-11 w-full rounded-xl bg-[var(--ink)] text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[var(--bg)]"
                >
                  Save Profile Settings
                </button>
              </div>

              {members.filter(m=>m.isActive).length>1&&<div className="ui-panel space-y-2">
                <button type="button" className="ui-button" onClick={()=>setArchiveConfirm(!archiveConfirm)}>Archive profile</button>
                {archiveConfirm&&<><p className="text-xs">Hide {activeMember.displayName} from the active profile picker? Their wardrobe and history are preserved.</p><div className="toolbar"><button type="button" className="ui-button" onClick={()=>setArchiveConfirm(false)}>Cancel</button><button type="button" className="ui-button ui-primary" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{const r=await fetch('/api/users/'+activeMember.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({isActive:false})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Could not archive profile');onSelectMember(members.find(m=>m.isActive&&m.id!==activeMember.id)!.id)}catch(e){setError(e instanceof Error?e.message:'Archive failed')}finally{setBusy(false)}}}>Confirm archive</button></div></>}
              </div>}
              <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                <p className="text-xs font-semibold">Add Family Member</p>
                <div className="flex gap-2">
                  <input
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Display name (e.g. Kid's wardrobe)"
                    className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleAddMember}
                    className="h-10 rounded-xl bg-[var(--ink)] px-4 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SCENARIOS */}
          {section === 'scenarios' && (
            <div className="space-y-3">
              <div className="space-y-2">
                {scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-white px-3.5 py-2.5 dark:border-[var(--border)] dark:bg-[var(--surface)]"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-semibold">
                        {scenarioGlyph(sc)} {sc.name}
                      </p>
                      <p className="text-[11px] opacity-65">
                        {sc.weatherBand} · Target {sc.targetOutfits} · Cap {sc.repeatCap}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => toggleScenarioActive(sc)}
                      className="h-9 rounded-xl border border-[var(--border)] px-3 text-[11px] font-semibold dark:border-[var(--line-strong)]"
                    >
                      {sc.isActive ? 'Archive' : 'Restore'}
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                <p className="text-xs font-semibold">Add Occasion / Trip</p>
                <input
                  value={newScName}
                  onChange={(e) => setNewScName(e.target.value)}
                  placeholder="Scenario name (e.g. Italy Summer Trip)"
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newScWeather}
                    onChange={(e) => setNewScWeather(e.target.value as ScenarioWeatherBand)}
                    className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  >
                    <option value="Both">Both</option>
                    <option value="Hot">Hot</option>
                    <option value="Cold">Cold</option>
                  </select>
                  <input
                    type="number"
                    value={newScTarget}
                    onChange={(e) => setNewScTarget(Number(e.target.value))}
                    placeholder="Target"
                    className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <input
                    type="number"
                    value={newScCap}
                    onChange={(e) => setNewScCap(Number(e.target.value))}
                    placeholder="Cap"
                    className="h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                </div>
                <input
                  value={newScBrief}
                  onChange={(e) => setNewScBrief(e.target.value)}
                  placeholder="Dress code / styling brief (optional)"
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAddScenario}
                  className="h-10 w-full rounded-xl bg-[var(--ink)] text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
                >
                  + Add Scenario
                </button>
              </div>
            </div>
          )}

          {/* SIZES, BRANDS & BUDGETS */}
          {section === 'preferences' && (
            <div className="space-y-3">
              {/* Brands */}
              <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                <p className="text-xs font-semibold">Favourite Brands ({activeMember.brands.length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {activeMember.brands.map((b, idx) => (
                    <span
                      key={idx}
                      className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs dark:bg-[var(--border)]"
                    >
                      {String(b.name ?? b.brand ?? JSON.stringify(b))}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    placeholder="Add brand (e.g. COS, Uniqlo)"
                    className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <button
                    type="button"
                    disabled={busy || !newBrand.trim()}
                    onClick={() => {
                      const next = [...activeMember.brands, { name: newBrand.trim(), role: 'favourite' }];
                      setNewBrand('');
                      saveMemberSettings({ brands: next }, 'Brand added!');
                    }}
                    className="h-10 rounded-xl bg-[var(--ink)] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Sizes */}
              <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                <p className="text-xs font-semibold">Sizes ({activeMember.sizes.length})</p>
                <div className="space-y-1 text-xs">
                  {activeMember.sizes.map((s, idx) => (
                    <div key={idx} className="flex justify-between rounded-lg bg-[var(--surface)] px-2.5 py-1.5 dark:bg-[var(--border)]">
                      <span>{String(s.category ?? s.brand ?? 'Item')}</span>
                      <span className="font-semibold">{String(s.size ?? '')}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newSizeCat}
                    onChange={(e) => setNewSizeCat(e.target.value)}
                    placeholder="Category (e.g. Shirts)"
                    className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <input
                    value={newSizeVal}
                    onChange={(e) => setNewSizeVal(e.target.value)}
                    placeholder="Size"
                    className="h-10 w-20 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <button
                    type="button"
                    disabled={busy || !newSizeCat.trim() || !newSizeVal.trim()}
                    onClick={() => {
                      const next = [...activeMember.sizes, { category: newSizeCat.trim(), size: newSizeVal.trim() }];
                      setNewSizeCat('');
                      setNewSizeVal('');
                      saveMemberSettings({ sizes: next }, 'Size saved!');
                    }}
                    className="h-10 rounded-xl bg-[var(--ink)] px-3 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Budgets */}
              <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
                <p className="text-xs font-semibold">Budget Rules ({activeMember.budgetRules.length})</p>
                <div className="space-y-1 text-xs">
                  {activeMember.budgetRules.map((b, idx) => (
                    <div key={idx} className="flex justify-between rounded-lg bg-[var(--surface)] px-2.5 py-1.5 dark:bg-[var(--border)]">
                      <span>{String(b.category ?? b.scope ?? 'Rule')}</span>
                      <span className="font-semibold">{String(b.max ?? b.limit ?? '')}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newBudgetCat}
                    onChange={(e) => setNewBudgetCat(e.target.value)}
                    placeholder="Category"
                    className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <input
                    value={newBudgetMax}
                    onChange={(e) => setNewBudgetMax(e.target.value)}
                    placeholder="Max $"
                    className="h-10 w-24 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs dark:border-[var(--line-strong)] dark:bg-[#161618]"
                  />
                  <button
                    type="button"
                    disabled={busy || !newBudgetCat.trim() || !newBudgetMax.trim()}
                    onClick={() => {
                      const next = [...activeMember.budgetRules, { category: newBudgetCat.trim(), max: newBudgetMax.trim() }];
                      setNewBudgetCat('');
                      setNewBudgetMax('');
                      saveMemberSettings({ budgetRules: next }, 'Budget rule saved!');
                    }}
                    className="h-10 rounded-xl bg-[var(--ink)] px-3 text-xs font-semibold text-white dark:bg-white dark:text-[var(--bg)]"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PRIVATE REFERENCE PHOTOS (R2) */}
          {section === 'photos' && (
            <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <p className="text-xs leading-relaxed opacity-75">
                Stored privately in Cloudflare R2 (never public). Upload at least 3 clear photos of{' '}
                <strong>{activeMember.displayName}</strong> to enable Gemini Nano Banana AI Try-On.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {activeMember.referenceMedia.map((m) => (
                  <div
                    key={m.id}
                    className="aspect-[3/4] overflow-hidden rounded-xl bg-[var(--surface)] dark:bg-[var(--border)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaUrl(m.id)}
                      alt="Reference photo"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ))}
              </div>
              <label className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-dashed border-[#D6D3CD] text-xs font-semibold dark:border-[var(--line-strong)]">
                <span>{busy ? 'Uploading...' : '📷 Upload Reference Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadRefPhoto(f);
                  }}
                />
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="h-11 w-full rounded-2xl border border-[var(--border)] text-xs font-semibold opacity-75 hover:opacity-100 dark:border-[var(--line-strong)]"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
