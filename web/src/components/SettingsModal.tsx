'use client';

import { useState } from 'react';
import type { IconName } from './StylistIcons';
import { AiWorking, Chip, FieldMessage, Overlay, SafeImage } from './StylistUI';
import { Photo } from './Photo';
import { Icon } from './StylistIcons';
import { LearnedTasteSection } from './LearnedTasteSection';
import { normalizeTryonMode } from './ui-model';
import { groupOccasions, occasionLabel, occasionContext } from './occasion-groups';
import { mediaUrl, scenarioGlyph, uploadMediaFile } from './format';
import {
  GARMENT_CATEGORIES,
  type GarmentCategory,
  type InspirationRecord,
  type MemberRecord,
  type ScenarioRecord,
  type ScenarioWeatherBand,
} from './types';

export function SettingsModal({
  inspirations = [],
  authEmail,
  members,
  activeMember,
  scenarios,
  onSelectMember,
  onClose,
  onRefresh,
  onSignOut,
  onOpenTasks,
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  aiCompareAvailable = false,
  tryonGradingAvailable = false,
}: {
  inspirations?: InspirationRecord[];
  authEmail: string;
  members: MemberRecord[];
  activeMember: MemberRecord;
  scenarios: ScenarioRecord[];
  onSelectMember: (id: string) => void;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
  onOpenTasks?: () => void;
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  aiCompareAvailable?: boolean;
  tryonGradingAvailable?: boolean;
}) {
  
  const [repeatCapOverall, setRepeatCapOverall] = useState(activeMember.repeatCapOverall);
  const [exemptCats, setExemptCats] = useState<GarmentCategory[]>(activeMember.repeatExemptCats);
  const [tryonMode, setTryonMode] = useState<string>(normalizeTryonMode(activeMember.tryonMode));
  // REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS
  const [aiCompareEnabled, setAiCompareEnabled] = useState(
    Boolean(activeMember.aiCompareEnabled ?? activeMember.tryonGradingEnabled),
  );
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

  const [page, setPage] = useState<null | 'prof' | 'learn' | 'occ' | 'sbb' | 'ref' | 'insp' | 'people'>(null);
  const prefs = activeMember.stylist ?? { preferUnused: false, suggestToBuy: false };
  const [inspAdding, setInspAdding] = useState(0);
  const [inspOpen, setInspOpen] = useState<string | null>(null);
  const [inspTags, setInspTags] = useState<Record<string, string[]>>({});
  const occGroups = groupOccasions(scenarios.filter((s) => s.isActive));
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

  const [editSc,setEditSc]=useState<{id:string;name:string;weatherBand:ScenarioWeatherBand;targetOutfits:number;repeatCap:number;brief:string}|null>(null);
  async function saveScenario() {
    if(!editSc)return;
    if(!editSc.name.trim()){setError('Enter an occasion name.');return;}
    if(!Number.isInteger(editSc.targetOutfits)||editSc.targetOutfits<1||editSc.targetOutfits>200||!Number.isInteger(editSc.repeatCap)||editSc.repeatCap<1||editSc.repeatCap>50){setError('Outfits to keep ready must be 1–200 and times an item can repeat 1–50.');return;}
    setBusy(true);setError(null);
    try{
      const res=await fetch(`/api/scenarios/${editSc.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:editSc.name.trim(),weatherBand:editSc.weatherBand,targetOutfits:editSc.targetOutfits,repeatCap:editSc.repeatCap,brief:editSc.brief.trim()})});
      const json=(await res.json().catch(()=>({}))) as {error?:string};
      if(!res.ok)throw new Error(json.error||'Could not save occasion');
      setEditSc(null);await onRefresh();setMsg('Occasion saved');
    }catch(err){setError(err instanceof Error?err.message:'Could not save occasion')}finally{setBusy(false)}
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

  // Dec 26 (his words): "Let's add inspirations in the settings. This is the section where user can add photos of thier
  // ideal outfits and also tag an occasion that they prefer to wear it for." Each photo is read once when it's added.
  async function addInspirations(files: FileList | null) {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith('image/')).slice(0, 6);
    if (!list.length) return;
    setError(null); setMsg(null);
    let lastId: string | null = null;
    for (const file of list) {
      setInspAdding((n) => n + 1);
      try {
        const form = new FormData(); form.set('file', file); form.set('userId', activeMember.id); form.set('scenarioIds', '[]');
        const res = await fetch('/api/inspirations', { method: 'POST', body: form });
        const json = (await res.json().catch(() => ({}))) as { inspiration?: { id: string }; error?: string };
        if (!res.ok || !json.inspiration) throw new Error(json.error || 'Could not add that photo.');
        lastId = json.inspiration.id;
      } catch (err) { setError(err instanceof Error ? err.message : 'Could not add that photo.'); }
      finally { setInspAdding((n) => n - 1); }
    }
    await onRefresh();
    if (lastId && list.length === 1) setInspOpen(lastId); // one photo: open it to pick its occasions
  }
  const tagsOf = (x: InspirationRecord) => inspTags[x.id] ?? x.scenarioIds;
  const occText = (ids: string[]) => { const labels = occGroups.filter((g) => g.variants.some((v) => ids.includes(v.id))).map((g) => g.label); return labels.length ? labels.join(', ') : 'Any occasion'; };
  async function setInspOccasion(x: InspirationRecord, groupId: string) {
    const cur = tagsOf(x);
    const g = occGroups.find((y) => y.id === groupId);
    const ids = g ? g.variants.map((v) => v.id) : [];
    const on = g ? g.variants.some((v) => cur.includes(v.id)) : false;
    const next = !g ? [] : on ? cur.filter((id) => !ids.includes(id)) : [...new Set([...cur, ...ids])];
    setInspTags((t) => ({ ...t, [x.id]: next }));
    try {
      const res = await fetch('/api/inspirations/' + x.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scenarioIds: next }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || 'Could not save the occasions.');
      await onRefresh();
    } catch (err) { setInspTags((t) => ({ ...t, [x.id]: cur })); setError(err instanceof Error ? err.message : 'Could not save the occasions.'); }
  }
  async function removeInspiration(x: InspirationRecord) {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/inspirations/' + x.id, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove the photo.');
      setInspOpen(null); await onRefresh(); setMsg('Photo removed');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove the photo.'); } finally { setBusy(false); }
  }
  const openInsp = inspirations.find((x) => x.id === inspOpen);

  return (
    <>
    <Overlay full title={page ? PAGE_TITLES[page] : 'Settings'} onClose={onClose} onBack={page ? () => { setPage(null); setMsg(null); setError(null); } : undefined}>
      <div className="settings-content">
          {msg && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{msg}</p>}
          <FieldMessage>{error}</FieldMessage>
          {/* Dec 22: one list of rows; each opens its own page. */}
          {!page && <>
            <div className="sgrp" style={{ marginTop: 4 }}>{activeMember.displayName}</div>
            <SetRow icon="gear" title="Profile and limits" sub={`Repeat cap ${repeatCapOverall}${homeLocation ? ' · ' + homeLocation : ''}`} onClick={() => setPage('prof')} />
            <SetRow icon="looks" title="Occasions" sub={count(scenarios.filter((s) => s.isActive).length, 'occasion')} onClick={() => setPage('occ')} />
            <SetRow icon="tag" title="Sizes, brands and budgets" sub={[count(activeMember.sizes.length, 'size'), count(activeMember.brands.length, 'brand'), count(activeMember.budgetRules.length, 'budget')].join(' · ')} onClick={() => setPage('sbb')} />
            <SetRow icon="camera" title="Reference photos" sub={`${activeMember.referenceMedia.length} photo${activeMember.referenceMedia.length === 1 ? '' : 's'}`} onClick={() => setPage('ref')} />
            <SetRow icon="image" title="Inspirations" sub={`${count(inspirations.length, 'photo')} of outfits you love`} onClick={() => setPage('insp')} />
            <SetRow icon="spark" title="What I've learned" sub="From what you keep, hide and note" onClick={() => setPage('learn')} />
            <div className="sgrp">Family</div>
            <SetRow icon="hanger" title="People" sub={`${count(members.filter((m) => m.isActive).length, 'profile')}${members.some((m) => !m.isActive) ? ` · ${members.filter((m) => !m.isActive).length} archived` : ''}`} onClick={() => setPage('people')} />
            {onOpenTasks && <SetRow icon="check" title="Tasks" sub="What's running and what failed" onClick={onOpenTasks} />}
            <button type="button" onClick={onSignOut} className="srw signout"><span className="t">Sign out<small>{authEmail}</small></span></button>
          </>}
          {/* CAPS & PROFILE */}
          {page === 'prof' && <div>

            <div className="space-y-4">
              <div className="ui-panel space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="fld">
                    <small>Overall repeat cap</small>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={repeatCapOverall}
                      onChange={(e) => setRepeatCapOverall(Number(e.target.value))}
                      className="inp"
                    />
                  </label>
                  <label className="fld">
                    <small>Currency</small>
                    <input
                      maxLength={3}
                      value={defaultCurrency}
                      onChange={(e) => setDefaultCurrency(e.target.value.toUpperCase())}
                      className="inp"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="fld">
                    <small>AI try-on mode</small>
                    <select
                      value={tryonMode}
                      onChange={(e) => setTryonMode(e.target.value)}
                      className="inp"
                    >
                      <option value="ai">On · refresh after edits</option>
                      <option value="off">Off</option>
                    </select>
                  </label>
                  <label className="fld">
                    <small>Home location</small>
                    <input
                      value={homeLocation}
                      onChange={(e) => setHomeLocation(e.target.value)}
                      placeholder="City / Climate"
                      className="inp"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs opacity-70">Repeat-exempt categories</p>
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
                          className={`chip${on?' on':''}`} aria-pressed={on}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* REMOVE WITH TRYON_BLIND_GRADING / OUTFIT_COMPARE_MODELS */}
                {(aiCompareAvailable || tryonGradingAvailable) && (
                  <label
                    className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)] p-3"
                    style={{ cursor: busy ? 'not-allowed' : 'pointer' }}
                  >
                    <div>
                      <div className="text-sm font-semibold">Compare models</div>
                      <div className="text-xs opacity-70">Try on makes 4 images to grade. Generate outfits makes twice the looks.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={aiCompareEnabled}
                      disabled={busy}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setAiCompareEnabled(next);
                        void saveMemberSettings(
                          { aiCompareEnabled: next },
                          next ? 'Model comparison turned on.' : 'Classic mode restored.',
                        );
                      }}
                      style={{ marginTop: 2, width: 18, height: 18 }}
                    />
                  </label>
                )}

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
                  className="btn"
                >
                  Save profile settings
                </button>
              </div>

              {/* Dec 26: How the stylist picks. Each switch saves as soon as it's tapped. */}
              <div>
                <div className="lbl">How the stylist picks</div>
                <div className="tcard" style={{ marginTop: 0 }}><label className="th"><Icon name="hanger" size={18} /><span>Use unused items first<small>{prefs.preferUnused ? 'Items not in any outfit go in first' : 'Off: the repeat cap spreads items out'}</small></span><input type="checkbox" role="switch" className="sw2" checked={prefs.preferUnused} disabled={busy} onChange={(e) => void saveMemberSettings({ stylist: { preferUnused: e.target.checked } }, e.target.checked ? 'Unused items go first.' : 'Unused items first is off.')} aria-label="Use unused items first" /></label></div>
                <div className="tcard" style={{ marginTop: 6 }}><label className="th"><Icon name="bag" size={18} /><span>Suggest items to buy<small>{prefs.suggestToBuy ? 'Only with an inspiration photo: when nothing you own fits, the stylist finds items to buy' : 'Off: outfits use only what you own'}</small></span><input type="checkbox" role="switch" className="sw2" checked={prefs.suggestToBuy} disabled={busy} onChange={(e) => void saveMemberSettings({ stylist: { suggestToBuy: e.target.checked } }, e.target.checked ? 'Items to buy can be suggested with an inspiration photo.' : 'Outfits use only what you own.')} aria-label="Suggest items to buy" /></label></div>
              </div>

              {members.filter(m=>m.isActive).length>1&&<div className="ui-panel space-y-2">
                <button type="button" className="ui-button" onClick={()=>setArchiveConfirm(!archiveConfirm)}>Archive profile</button>
                {archiveConfirm&&<><p className="text-xs">Hide {activeMember.displayName} from the active profile picker? Their wardrobe and history are preserved.</p><div className="toolbar"><button type="button" className="ui-button" onClick={()=>setArchiveConfirm(false)}>Cancel</button><button type="button" className="ui-button ui-primary" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{const r=await fetch('/api/users/'+activeMember.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({isActive:false})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Could not archive profile');onSelectMember(members.find(m=>m.isActive&&m.id!==activeMember.id)!.id)}catch(e){setError(e instanceof Error?e.message:'Archive failed')}finally{setBusy(false)}}}>Confirm archive</button></div></>}
              </div>}
            </div>
          </div>}

          {page === 'people' && <div className="space-y-4">
            <div className="ui-panel space-y-1">{members.filter((m) => m.isActive).map((m) => <button key={m.id} type="button" className="mrow" onClick={() => onSelectMember(m.id)}>{m.displayName}{m.id === activeMember.id && <span className="r">Current</span>}</button>)}</div>
          {members.some(m=>!m.isActive)&&<details className="ui-panel text-xs"><summary>Archived profiles</summary>{members.filter(m=>!m.isActive).map(m=><div key={m.id} className="toolbar justify-between mt-2"><span>{m.displayName}</span><button type="button" className="ui-button" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{const r=await fetch('/api/users/'+m.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({isActive:true})});if(!r.ok)throw new Error('Could not restore profile');await onRefresh();setMsg('Profile restored')}catch(e){setError(e instanceof Error?e.message:'Restore failed')}finally{setBusy(false)}}}>Restore</button></div>)}</details>}
              <div className="ui-panel space-y-2">
                <p className="text-xs font-semibold">Add family member</p>
                <div className="flex gap-2">
                  <input
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Their name"
                    className="inp"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleAddMember}
                    className="btn"
                  >
                    Add
                  </button>
                </div>
              </div>
          </div>}

          {page === 'learn' && <LearnedTasteSection userId={activeMember.id} />}

          {/* SCENARIOS */}
          {page === 'occ' && <div>

            <div className="space-y-3">
              <div className="space-y-2">
                {scenarios.map((sc) => editSc?.id===sc.id ? (
                  <div key={sc.id} className="ui-panel space-y-2.5">
                    <label className="fld"><small>Name</small><input value={editSc.name} autoFocus onChange={e=>setEditSc({...editSc,name:e.target.value})}/></label>
                    <div className="lbl" style={{margin:'4px 0'}}>Weather</div>
                    <div className="wrap">{(['Hot','Cold','Both'] as ScenarioWeatherBand[]).map(w=><button key={w} type="button" className={'chip'+(editSc.weatherBand===w?' on':'')} aria-pressed={editSc.weatherBand===w} onClick={()=>setEditSc({...editSc,weatherBand:w})}>{w==='Both'?'Hot and cold':w}</button>)}</div>
                    <div className="grid grid-cols-2 gap-2"><label className="fld"><small>Outfits to keep ready</small><input type="number" inputMode="numeric" value={editSc.targetOutfits} onChange={e=>setEditSc({...editSc,targetOutfits:Number(e.target.value)})}/></label><label className="fld"><small>Times an item can repeat</small><input type="number" inputMode="numeric" value={editSc.repeatCap} onChange={e=>setEditSc({...editSc,repeatCap:Number(e.target.value)})}/></label></div>
                    <label className="fld"><small>What it's for</small><input value={editSc.brief} onChange={e=>setEditSc({...editSc,brief:e.target.value})}/></label>
                    <div className="btns" style={{marginTop:4}}><button type="button" className="btn ghost" onClick={()=>setEditSc(null)}>Cancel</button><button type="button" className="btn" disabled={busy} onClick={()=>void saveScenario()}>Save</button></div>
                  </div>
                ) : (
                  <div key={sc.id} className="orw">
                    <div>
                      <b>{scenarioGlyph(sc)} {occasionLabel(sc)}</b>
                      <small>{sc.weatherBand==='Both'?'Hot and cold':sc.weatherBand==='Hot'?'Hot only':'Cold only'}{scenarios.filter(other=>other.userId===sc.userId&&other.weatherBand===sc.weatherBand&&occasionLabel(other)===occasionLabel(sc)).length>1?' · '+occasionContext(sc):''} · {sc.targetOutfits} ready · repeat {sc.repeatCap}{sc.isActive?'':' · removed'}</small>
                    </div>
                    <span className="ras">
                      <button type="button" className="ra" disabled={busy} aria-label={'Edit '+occasionLabel(sc)} onClick={()=>setEditSc({id:sc.id,name:sc.name,weatherBand:sc.weatherBand,targetOutfits:sc.targetOutfits,repeatCap:sc.repeatCap,brief:sc.brief??''})}><Icon name="pen" size={17}/><small>Edit</small></button>
                      <button type="button" className="ra" disabled={busy} aria-label={(sc.isActive?'Remove ':'Restore ')+occasionLabel(sc)} onClick={() => toggleScenarioActive(sc)}><Icon name={sc.isActive?'x':'back'} size={17}/><small>{sc.isActive?'Remove':'Restore'}</small></button>
                    </span>
                  </div>
                ))}
              </div>

              <div className="ui-panel space-y-2.5">
                <p className="text-xs font-semibold">Add occasion / trip</p>
                <input
                  value={newScName}
                  onChange={(e) => setNewScName(e.target.value)}
                  placeholder="Scenario name (e.g. Italy Summer Trip)"
                  className="inp"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newScWeather}
                    onChange={(e) => setNewScWeather(e.target.value as ScenarioWeatherBand)}
                    className="inp"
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
                    className="inp"
                  />
                  <input
                    type="number"
                    value={newScCap}
                    onChange={(e) => setNewScCap(Number(e.target.value))}
                    placeholder="Cap"
                    className="inp"
                  />
                </div>
                <input
                  value={newScBrief}
                  onChange={(e) => setNewScBrief(e.target.value)}
                  placeholder="Dress code / styling brief (optional)"
                  className="inp"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAddScenario}
                  className="btn"
                >
                  Add occasion
                </button>
              </div>
            </div>
          </div>}

          {/* SIZES, BRANDS & BUDGETS */}
          {page === 'sbb' && <div>

            <div className="space-y-3">
              {/* Brands */}
              <div className="ui-panel space-y-2">
                <p className="text-xs font-semibold">Favourite brands ({activeMember.brands.length})</p>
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
                    className="inp"
                  />
                  <button
                    type="button"
                    disabled={busy || !newBrand.trim()}
                    onClick={() => {
                      const next = [...activeMember.brands, { name: newBrand.trim(), role: 'favourite' }];
                      setNewBrand('');
                      saveMemberSettings({ brands: next }, 'Brand added!');
                    }}
                    className="btn"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Sizes */}
              <div className="ui-panel space-y-2">
                <p className="text-xs font-semibold">Sizes ({activeMember.sizes.length})</p>
                <div className="fld">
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
                    className="inp"
                  />
                  <input
                    value={newSizeVal}
                    onChange={(e) => setNewSizeVal(e.target.value)}
                    placeholder="Size"
                    className="inp"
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
                    className="btn"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Budgets */}
              <div className="ui-panel space-y-2">
                <p className="text-xs font-semibold">Budget rules ({activeMember.budgetRules.length})</p>
                <div className="fld">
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
                    className="inp"
                  />
                  <input
                    value={newBudgetMax}
                    onChange={(e) => setNewBudgetMax(e.target.value)}
                    placeholder="Max $"
                    className="inp"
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
                    className="btn"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </div>}

          {/* PRIVATE REFERENCE PHOTOS (R2) */}
          {page === 'insp' && <div>
            <p className="secs" style={{ margin: '0 0 12px' }}>Outfits you love, each for the occasions you'd wear it to. Every Generate for that occasion follows them.</p>
            <div className="insg">
              {inspirations.map((x) => <div className="cell" key={x.id}><button type="button" className="insT" aria-label={'Inspiration: ' + occText(tagsOf(x))} onClick={() => setInspOpen(x.id)}>{x.mediaId ? <Photo id={x.mediaId} w={400} alt="" /> : <Icon name="image" size={22} />}</button><span className="cap"><span>{occText(tagsOf(x))}</span></span></div>)}
              {Array.from({ length: inspAdding }, (_, i) => <div className="cell" key={'adding-' + i}><AiWorking className="insT" label="Reading the photo" /><span className="cap" aria-hidden="true">&nbsp;</span></div>)}
              <div className="cell"><label className="insT add" aria-label="Add an inspiration photo"><Icon name="plus" size={22} width={1.5} /><input type="file" accept="image/*" multiple hidden onChange={(e) => { void addInspirations(e.target.files); e.target.value = ''; }} /></label><span className="cap"><span>Add a photo</span></span></div>
            </div>
          </div>}

          {page === 'ref' && <div>

            <div className="ui-panel space-y-3">
              <p className="text-xs leading-relaxed opacity-75">
                Try-ons use photos of <strong>{activeMember.displayName}</strong> whenever available. Without reference photos, try-ons use a mannequin. Upload up to three clear photos for better likeness. Photos are stored privately.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {activeMember.referenceMedia.map((m) => (
                  <div
                    key={m.id}
                    className="aspect-[3/4] overflow-hidden rounded-xl bg-[var(--surface)] dark:bg-[var(--border)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <SafeImage
                      src={mediaUrl(m.id,400)}
                      lazy
                      alt="Reference photo"
                      className="h-full w-full object-contain"
                    />
                  </div>
                ))}
              </div>
              <label className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-dashed border-[#D6D3CD] text-xs font-semibold dark:border-[var(--line-strong)]">
                <span>{busy ? 'Uploading...' : '📷 Upload reference photo'}</span>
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
          </div>}

        </div>
    </Overlay>
    {openInsp && <Overlay title="Inspiration" onClose={() => setInspOpen(null)}>
      <div className="gphv">{openInsp.mediaId && <Photo id={openInsp.mediaId} w={800} alt="" />}</div>
      <div className="lbl">Wear it for</div>
      <div className="wrap">
        <Chip on={!tagsOf(openInsp).length} onClick={() => void setInspOccasion(openInsp, '')}>Any</Chip>
        {occGroups.map((g) => <Chip key={g.id} on={g.variants.some((v) => tagsOf(openInsp).includes(v.id))} onClick={() => void setInspOccasion(openInsp, g.id)}>{g.label}</Chip>)}
      </div>
      <p className="secs" style={{ margin: '12px 0 0' }}>The stylist reads it as: {openInsp.note}</p>
      <div className="btns" style={{ paddingBottom: 6 }}><button type="button" className="btn ghost" disabled={busy} onClick={() => void removeInspiration(openInsp)}>Remove photo</button></div>
    </Overlay>}
    </>
  );
}

const PAGE_TITLES = { prof: 'Profile and limits', insp: 'Inspirations', learn: "What I've learned", occ: 'Occasions', sbb: 'Sizes, brands and budgets', ref: 'Reference photos', people: 'People' } as const;

function SetRow({ icon, title, sub, onClick }: { icon: IconName; title: string; sub: string; onClick: () => void }) {
  return <button type="button" className="srw" onClick={onClick}><Icon name={icon} size={20} /><span className="t">{title}<small>{sub}</small></span><span className="chev"><Icon name="back" size={16} /></span></button>;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
