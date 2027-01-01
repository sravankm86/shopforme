'use client';

import { useEffect, useState } from 'react';
import type { IconName } from './StylistIcons';
import { AiWorking, Chip, FieldMessage, Overlay, SafeImage } from './StylistUI';
import { Photo } from './Photo';
import { Icon } from './StylistIcons';
import { LearnedTasteSection } from './LearnedTasteSection';
import { normalizeTryonMode } from './ui-model';
import { BUDGET_SCOPES, brandDraft, brandEntry, brandOk, brandSub, brandTitle, budgetDraft, budgetEntry, budgetOk, budgetSub, budgetTitle, scopeLabel, sizeDraft, sizeEntry, sizeOk, sizeSub, sizeTitle, type BrandDraft, type BudgetDraft, type Entry, type SizeDraft } from './settings-entries';
import { groupOccasions, occasionLabel, occasionContext } from './occasion-groups';
import { mediaUrl, scenarioGlyph, uploadMediaFile } from './format';
import {
  GARMENT_CATEGORIES,
  type GarmentCategory,
  type InspirationRecord,
  type PolicyRecord,
  type MemberRecord,
  type ScenarioRecord,
  type ScenarioWeatherBand,
} from './types';

export function SettingsModal({
  inspirations = [],
  rules = [],
  authEmail,
  members,
  activeMember,
  scenarios,
  onSelectMember,
  onClose,
  onRefresh,
  onSignOut,
  onOpenTasks,
}: {
  inspirations?: InspirationRecord[];
  rules?: PolicyRecord[];
  authEmail: string;
  members: MemberRecord[];
  activeMember: MemberRecord;
  scenarios: ScenarioRecord[];
  onSelectMember: (id: string) => void;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
  onOpenTasks?: () => void;
}) {
  
  const [repeatCapOverall, setRepeatCapOverall] = useState(activeMember.repeatCapOverall);
  const [exemptCats, setExemptCats] = useState<GarmentCategory[]>(activeMember.repeatExemptCats);
  const [tryonMode, setTryonMode] = useState<string>(normalizeTryonMode(activeMember.tryonMode));
  const [homeLocation, setHomeLocation] = useState(activeMember.homeLocation || '');
  const [defaultCurrency, setDefaultCurrency] = useState(activeMember.defaultCurrency || 'USD');

  // Add member
  const [archiveConfirm,setArchiveConfirm]=useState(false);
  const [newMemberName, setNewMemberName] = useState('');

  // Sizes, brands and budgets: the entry being added or edited on its full page (index null = new)
  const [ent, setEnt] = useState<EntState | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [undo, setUndo] = useState<null | (() => void)>(null);

  const [page, setPage] = useState<null | 'prof' | 'learn' | 'occ' | 'sbb' | 'ref' | 'insp' | 'share' | 'people' | 'rules'>(null);
  // Dec 28: Settings > Share from iPhone. The key is fetched only on that page, never kept anywhere else.
  const [shareKey, setShareKey] = useState<string | null>(null);
  const shareOn = Boolean(activeMember.shortcut?.on);
  const shareAddress = (typeof window !== 'undefined' ? window.location.origin : '') + '/api/intake';
  async function shortcutKey(off = false) {
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/users/${activeMember.id}/shortcut-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(off ? { off: true } : {}) });
      const json = (await res.json()) as { key?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not change the key');
      setShareKey(json.key ?? null);
      if (off || !shareOn) { await onRefresh(); setMsg(off ? 'Key turned off. Old Shortcuts stop working.' : 'Key made'); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not change the key'); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (page === 'share' && shareOn && !shareKey) void shortcutKey(); }, [page, shareOn]);
  useEffect(() => { setShareKey(null); }, [activeMember.id]);
  async function copyText(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); setMsg(done); } catch { setError('Copy did not work here. Press and hold the text to copy it.'); }
  }
  const [inspAdding, setInspAdding] = useState(0);
  const [inspOpen, setInspOpen] = useState<string | null>(null);
  const [inspTags, setInspTags] = useState<Record<string, string[]>>({});
  const occGroups = groupOccasions(scenarios.filter((s) => s.isActive));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Saved messages show as the app's toast at the bottom, so nothing pushes the page down.
  useEffect(() => { if (!msg) return; const t = setTimeout(() => { setMsg(null); setUndo(null); }, 5000); return () => clearTimeout(t); }, [msg]);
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
      setAddingMember(false);
      await onRefresh();
      onSelectMember(json.user.id);
      setMsg('Family member added');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add member');
    } finally {
      setBusy(false);
    }
  }

  // Dec 30 (simplicity audit, his "make all the above changes"): one row per occasion. An occasion stored as one row per
  // weather is edited, removed and restored as one; weather stays on items and on each Generate.
  const [editSc,setEditSc]=useState<{id:string|null;ids:string[];label:string;brief0?:string;name:string;weatherBand:ScenarioWeatherBand;targetOutfits:number;repeatCap:number;brief:string}|null>(null);
  const [scError,setScError]=useState<string|null>(null);
  // One full page for adding and editing an occasion.
  async function saveScenario() {
    if(!editSc)return;
    if(!editSc.name.trim()){setScError('Enter an occasion name.');return;}
    if(!Number.isInteger(editSc.repeatCap)||editSc.repeatCap<1||editSc.repeatCap>50){setScError('Times an item can repeat must be 1 to 50.');return;}
    setBusy(true);setScError(null);
    try{
      const renamed=editSc.name.trim()!==editSc.label;
      const body={...(renamed||!editSc.id?{name:editSc.name.trim()}:{}),repeatCap:editSc.repeatCap,...(!editSc.id||editSc.brief.trim()!==(editSc.brief0??'').trim()?{brief:editSc.brief.trim()}:{})};
      for(const id of editSc.id?editSc.ids:[null]){
        const res=id?await fetch(`/api/scenarios/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}):await fetch('/api/scenarios',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:activeMember.id,...body,weatherBand:'Both',targetOutfits:editSc.targetOutfits})});
        const json=(await res.json().catch(()=>({}))) as {error?:string};
        if(!res.ok)throw new Error(json.error||'Could not save the occasion.');
      }
      const added=!editSc.id;setEditSc(null);await onRefresh();setMsg(added?'Occasion added':'Occasion saved');
    }catch(err){setScError(err instanceof Error?err.message:'Could not save the occasion.')}finally{setBusy(false)}
  }

  // Rules (audit step 2): Remove marks a rule retired and Restore brings it back; Keep and Edit make it his.
  const ruleRows = {
    keep: rules.filter((r) => r.status === 'active' && !r.suggestion),
    review: rules.filter((r) => r.status === 'active' && r.suggestion),
    removed: rules.filter((r) => r.status === 'retired'),
  };
  const [ruleEdit, setRuleEdit] = useState<{ id: string | null; text: string } | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  async function ruleCall(url: string, method: 'POST' | 'PATCH', body: object, fallback: string) {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(json.error || fallback);
  }
  async function setRuleStatus(ids: string[], status: 'active' | 'retired', text: string) {
    setBusy(true); setError(null); setUndo(null);
    try {
      await ruleCall('/api/policies', 'PATCH', { userId: activeMember.id, ids, status }, 'Could not update the rules.');
      await onRefresh(); setMsg(text);
      if (status === 'retired') setUndo(() => () => { setUndo(null); void setRuleStatus(ids, 'active', ids.length === 1 ? 'Rule restored' : 'Rules restored'); });
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update the rules.'); } finally { setBusy(false); }
  }
  async function keepRule(id: string) {
    setBusy(true); setError(null);
    try { await ruleCall('/api/policies/' + id, 'PATCH', { keep: true }, 'Could not keep the rule.'); await onRefresh(); setMsg('Rule kept'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not keep the rule.'); } finally { setBusy(false); }
  }
  async function saveRule() {
    if (!ruleEdit) return;
    setBusy(true); setRuleError(null);
    try {
      const text = ruleEdit.text.trim();
      if (ruleEdit.id) await ruleCall('/api/policies/' + ruleEdit.id, 'PATCH', { statement: text }, 'Could not save the rule.');
      else await ruleCall('/api/policies', 'POST', { userId: activeMember.id, statement: text }, 'Could not add the rule.');
      const added = !ruleEdit.id; setRuleEdit(null); await onRefresh(); setMsg(added ? 'Rule added' : 'Rule saved');
    } catch (err) { setRuleError(err instanceof Error ? err.message : 'Could not save the rule.'); } finally { setBusy(false); }
  }

  // Sizes, brands and budgets save the whole list, in the shape the stylist reads.
  const LIST = { size: 'sizes', brand: 'brands', budget: 'budgetRules' } as const;
  const [entError, setEntError] = useState<string | null>(null);
  async function saveEntry() {
    if (!ent) return;
    const key = LIST[ent.kind];
    const list = [...(activeMember[key] as Entry[])];
    const old = ent.index === null ? {} : list[ent.index] ?? {};
    const next = ent.kind === 'size' ? sizeEntry(ent.size!, old) : ent.kind === 'brand' ? brandEntry(ent.brand!, old) : budgetEntry(ent.budget!, activeMember.defaultCurrency || 'USD', old);
    if (ent.index === null) list.push(next); else list[ent.index] = next;
    setEntError(null);
    const ok = await saveList(key, list, ent.index === null ? { size: 'Size added', brand: 'Brand added', budget: 'Budget added' }[ent.kind] : 'Saved', setEntError);
    if (ok) setEnt(null);
  }
  async function removeEntry(key: 'sizes' | 'brands' | 'budgetRules', index: number, text: string) {
    const before = activeMember[key] as Entry[];
    const ok = await saveList(key, before.filter((_, i) => i !== index), text, setError);
    if (ok) setUndo(() => () => { setUndo(null); setMsg(null); void saveList(key, before, 'Restored', setError); });
  }
  async function saveList(key: 'sizes' | 'brands' | 'budgetRules', list: Entry[], text: string, fail: (m: string | null) => void) {
    setBusy(true); setMsg(null); setUndo(null);
    try {
      const res = await fetch(`/api/users/${activeMember.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: list }) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save that.');
      await onRefresh(); setMsg(text); return true;
    } catch (err) { fail(err instanceof Error ? err.message : 'Could not save that.'); return false; } finally { setBusy(false); }
  }
  async function restoreMember(m: MemberRecord) {
    setBusy(true); setError(null);
    try { const r = await fetch('/api/users/' + m.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: true }) }); if (!r.ok) throw new Error('Could not restore the profile.'); await onRefresh(); setMsg('Profile restored'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not restore the profile.'); } finally { setBusy(false); }
  }
  function saveProfile() {
    if (!Number.isInteger(repeatCapOverall) || repeatCapOverall < 1 || repeatCapOverall > 30) { setError('Overall repeat cap must be between 1 and 30.'); return; }
    if (!/^[A-Z]{3}$/.test(defaultCurrency)) { setError('Enter a three-letter currency code, like USD.'); return; }
    void saveMemberSettings({ repeatCapOverall, repeatExemptCats: exemptCats, tryonMode, homeLocation, defaultCurrency }, 'Saved');
  }

  async function toggleScenarioActive(ids: string[], active: boolean) {
    setBusy(true);
    setError(null);
    try {
      for (const id of ids) {
        const res = await fetch(`/api/scenarios/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: !active }),
        });
        if (!res.ok) throw new Error('Could not update the occasion');
      }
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
        const json = (await res.json().catch(() => ({}))) as { inspiration?: { id: string }; existing?: boolean; error?: string };
        if (!res.ok || !json.inspiration) throw new Error(json.error || 'Could not add that photo.');
        lastId = json.inspiration.id;
        if (json.existing) setMsg('That photo is already in Inspirations.');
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
    <Overlay full title={page ? PAGE_TITLES[page] : 'Settings'} onClose={onClose} onBack={page ? () => { setPage(null); setMsg(null); setUndo(null); setError(null); } : undefined} footer={page === 'prof' ? <button type="button" className="btn" disabled={busy} onClick={saveProfile}>Save</button> : page === 'rules' && ruleRows.review.length ? <button type="button" className="btn ghost" disabled={busy} onClick={() => void setRuleStatus(ruleRows.review.map((r) => r.id), 'retired', `${count(ruleRows.review.length, 'rule')} removed`)}>{`Remove the ${count(ruleRows.review.length, 'suggested rule')}`}</button> : page === 'share' ? (shareOn ? <button type="button" className="btn ghost" disabled={busy} onClick={() => void shortcutKey(true)}>Turn off key</button> : <button type="button" className="btn" disabled={busy} onClick={() => void shortcutKey()}>Turn on</button>) : undefined}>
      <div className="settings-content">
          <FieldMessage>{error}</FieldMessage>
          {/* Dec 22: one list of rows; each opens its own page. */}
          {!page && <>
            <div className="sgrp" style={{ marginTop: 4 }}>{activeMember.displayName}</div>
            <SetRow icon="gear" title="Profile and limits" sub={`Repeat cap ${repeatCapOverall}${homeLocation ? ' · ' + homeLocation : ''}`} onClick={() => setPage('prof')} />
            <SetRow icon="looks" title="Occasions" sub={count(scenarios.filter((s) => s.isActive).length, 'occasion')} onClick={() => setPage('occ')} />
            <SetRow icon="tag" title="Sizes, brands and budgets" sub={[count(activeMember.sizes.length, 'size'), count(activeMember.brands.length, 'brand'), count(activeMember.budgetRules.length, 'budget')].join(' · ')} onClick={() => setPage('sbb')} />
            <SetRow icon="camera" title="Reference photos" sub={`${activeMember.referenceMedia.length} photo${activeMember.referenceMedia.length === 1 ? '' : 's'}`} onClick={() => setPage('ref')} />
            <SetRow icon="image" title="Inspirations" sub={`${count(inspirations.length, 'photo')} · with kept outfits, your taste bar`} onClick={() => setPage('insp')} />
            <SetRow icon="spark" title="What I've learned" sub="From what you keep, hide and note" onClick={() => setPage('learn')} />
            <SetRow icon="note" title="Rules" sub={[count(ruleRows.keep.length + ruleRows.review.length, 'rule'), ruleRows.review.length ? `${ruleRows.review.length} to review` : ''].filter(Boolean).join(' · ')} onClick={() => setPage('rules')} />
            <SetRow icon="share" title="Share from iPhone" sub={shareOn ? 'On · Share > Add to watchlist' : 'Off'} onClick={() => setPage('share')} />
            <div className="sgrp">Family</div>
            <SetRow icon="hanger" title="People" sub={`${count(members.filter((m) => m.isActive).length, 'profile')}${members.some((m) => !m.isActive) ? ` · ${members.filter((m) => !m.isActive).length} archived` : ''}`} onClick={() => setPage('people')} />
            {onOpenTasks && <SetRow icon="check" title="Tasks" sub="What's running and what failed" onClick={onOpenTasks} />}
            <button type="button" onClick={onSignOut} className="srw signout"><span className="t">Sign out<small>{authEmail}</small></span></button>
          </>}
          {/* PROFILE AND LIMITS: one field per line, Save at the bottom (Dec 27 clean pass) */}
          {page === 'prof' && <div>
            <label className="fld"><small>Home location</small><input value={homeLocation} onChange={(e) => setHomeLocation(e.target.value)} placeholder="City or climate" autoComplete="off" /></label>
            <label className="fld"><small>Currency</small><input maxLength={3} value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value.toUpperCase())} placeholder="USD" autoComplete="off" /></label>
            <label className="fld"><small>Overall repeat cap</small><input type="number" inputMode="numeric" min={1} max={30} value={repeatCapOverall} onChange={(e) => setRepeatCapOverall(Number(e.target.value))} /></label>
            <div className="tcard"><label className="th"><Icon name="spark" size={18} /><span>Try on new looks<small>{tryonMode === 'ai' ? 'On: try-ons refresh after edits' : 'Off'}</small></span><input type="checkbox" role="switch" className="sw2" checked={tryonMode === 'ai'} onChange={(e) => setTryonMode(e.target.checked ? 'ai' : 'off')} aria-label="Try on new looks" /></label></div>
            <p className="secs" style={{ margin: '14px 2px 0' }}>{`Muse or another assistant: add a custom connector with ${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp and sign in with the Google account you use here. It can edit, hide and keep, never delete, using its own AI.`}</p>
            <div className="lbl">Can repeat without limit</div>
            <div className="wrap">{GARMENT_CATEGORIES.map((cat) => { const on = exemptCats.includes(cat); return <Chip key={cat} on={on} onClick={() => setExemptCats((prev) => on ? prev.filter((c) => c !== cat) : [...prev, cat])}>{cat}</Chip>; })}</div>
            {members.filter((m) => m.isActive).length > 1 && <div className="danger"><button type="button" onClick={() => setArchiveConfirm(true)}>Archive {activeMember.displayName}&apos;s profile</button></div>}
          </div>}

          {page === 'people' && <div>
            {members.filter((m) => m.isActive).map((m) => <button key={m.id} type="button" className="mrow" onClick={() => onSelectMember(m.id)}>{m.displayName}{m.id === activeMember.id && <span className="r"><Icon name="check" size={18} width={2} /></span>}</button>)}
            <AddRow label="Add family member" onClick={() => { setNewMemberName(''); setAddingMember(true); }} />
            {members.some((m) => !m.isActive) && <><div className="sgrp">Archived</div>{members.filter((m) => !m.isActive).map((m) => <div key={m.id} className="orw"><div><b>{m.displayName}</b></div><span className="ras"><button type="button" className="ra" disabled={busy} aria-label={'Restore ' + m.displayName} onClick={() => void restoreMember(m)}><Icon name="back" size={17} /><small>Restore</small></button></span></div>)}</>}
          </div>}

          {page === 'learn' && <LearnedTasteSection userId={activeMember.id} />}
          {/* RULES (Jan 1, audit step 2): his rules in his words. Suggested ones still reach the stylist until he removes them. */}
          {page === 'rules' && <div>
            <p className="secs" style={{ margin: '0 2px 10px' }}>The stylist follows these in every Generate and Find, with your inspirations, kept outfits and what it has learned.</p>
            {ruleRows.keep.map((r) => <EntryRow key={r.id} rule title={r.text} sub="" disabled={busy} onEdit={() => setRuleEdit({ id: r.id, text: r.text })} onRemove={() => void setRuleStatus([r.id], 'retired', 'Rule removed')} />)}
            <AddRow label="Add a rule" onClick={() => setRuleEdit({ id: null, text: '' })} />
            {ruleRows.review.length > 0 && <>
              <div className="sgrp">Suggested to remove</div>
              <p className="secs" style={{ margin: '0 2px 6px' }}>These look covered elsewhere or out of date. They still reach the stylist until you remove them.</p>
              {ruleRows.review.map((r) => <div key={r.id} className="orw rule"><div><b>{r.text}</b><small>{r.suggestion}</small></div><span className="ras">
                <button type="button" className="ra" disabled={busy} aria-label={'Keep rule: ' + r.text} onClick={() => void keepRule(r.id)}><Icon name="check" size={17} /><small>Keep</small></button>
                <button type="button" className="ra" disabled={busy} aria-label={'Remove rule: ' + r.text} onClick={() => void setRuleStatus([r.id], 'retired', 'Rule removed')}><Icon name="x" size={17} /><small>Remove</small></button>
              </span></div>)}
            </>}
            {ruleRows.removed.length > 0 && <>
              <div className="sgrp">Removed</div>
              {ruleRows.removed.map((r) => <div key={r.id} className="orw rule"><div><b>{r.text}</b></div><span className="ras"><button type="button" className="ra" disabled={busy} aria-label={'Restore rule: ' + r.text} onClick={() => void setRuleStatus([r.id], 'active', 'Rule restored')}><Icon name="back" size={17} /><small>Restore</small></button></span></div>)}
            </>}
          </div>}
          {page === 'share' && <div>
            <p className="secs" style={{ margin: '0 2px 10px' }}>Add a product page to {activeMember.displayName}&apos;s watchlist from Safari&apos;s Share button. The stylist reads it and makes 2 outfits with it, as with Add an item.</p>
            {shareOn && <>
              <div className="orw"><div><b>Address</b><small className="mono">{shareAddress}</small></div><span className="ras"><button type="button" className="ra" aria-label="Copy address" onClick={() => void copyText(shareAddress, 'Address copied')}><Icon name="copy" size={17} /><small>Copy</small></button></span></div>
              <div className="orw"><div><b>Your key</b><small className="mono">{shareKey ? shareKey.slice(0, 10) + '…' + shareKey.slice(-6) : 'Getting it…'}</small></div><span className="ras"><button type="button" className="ra" aria-label="Copy key" disabled={!shareKey} onClick={() => shareKey && void copyText(shareKey, 'Key copied')}><Icon name="copy" size={17} /><small>Copy</small></button></span></div>
              <div className="lbl">Set it up once in Shortcuts</div>
              <ol className="steps">
                <li>Tap +, name it Add to watchlist, and in its details turn on Show in Share Sheet.</li>
                <li>Add Get Contents of URL, paste the address, and under Show More set Method to POST.</li>
                <li>Add a header named Authorization and paste your key as its value.</li>
                <li>Set Request Body to JSON with one Text field: url, set to Shortcut Input.</li>
                <li>Add Show Notification with Contents of URL.</li>
              </ol>
              <p className="secs" style={{ margin: '10px 2px 0' }}>Then in Safari, tap Share and Add to watchlist. Turning the key off stops every Shortcut that uses it.</p>
            </>}
          </div>}

          {/* OCCASIONS: rows with Edit and Remove; Add and Edit open one full page */}
          {page === 'occ' && <div>
            {[...groupOccasions(scenarios).map((g) => ({ ids: g.variants.map((v) => v.id), label: g.label, sc: g.variants[0], active: true })), ...scenarios.filter((sc) => !sc.isActive).map((sc) => ({ ids: [sc.id], label: occasionLabel(sc), sc, active: false }))].map((row) => <div key={row.ids.join()} className="orw">
              <div>
                <b>{scenarioGlyph(row.sc)} {row.label}</b>
                <small>{[`Repeat ${row.sc.repeatCap}`, row.sc.brief?.trim(), row.active ? '' : 'removed'].filter(Boolean).join(' \u00b7 ')}</small>
              </div>
              <span className="ras">
                {row.active && <button type="button" className="ra" disabled={busy} aria-label={'Edit ' + row.label} onClick={() => setEditSc({ id: row.sc.id, ids: row.ids, label: row.label, name: row.label, weatherBand: row.sc.weatherBand, targetOutfits: row.sc.targetOutfits, repeatCap: row.sc.repeatCap, brief: row.sc.brief ?? '', brief0: row.sc.brief ?? '' })}><Icon name="pen" size={17} /><small>Edit</small></button>}
                <button type="button" className="ra" disabled={busy} aria-label={(row.active ? 'Remove ' : 'Restore ') + row.label} onClick={() => void toggleScenarioActive(row.ids, row.active)}><Icon name={row.active ? 'x' : 'back'} size={17} /><small>{row.active ? 'Remove' : 'Restore'}</small></button>
              </span>
            </div>)}
            <AddRow label="Add occasion" onClick={() => setEditSc({ id: null, ids: [], label: '', name: '', weatherBand: 'Both', targetOutfits: 15, repeatCap: 3, brief: '' })} />
          </div>}

          {/* SIZES, BRANDS AND BUDGETS: rows that show their values, Edit and Remove, an Add row per group */}
          {page === 'sbb' && <div>
            <div className="sgrp" style={{ marginTop: 0 }}>Usual sizes</div>
            {activeMember.sizes.map((e, i) => <EntryRow key={'s' + i} title={sizeTitle(e)} sub={sizeSub(e)} disabled={busy} onEdit={() => setEnt({ kind: 'size', index: i, size: sizeDraft(e) })} onRemove={() => void removeEntry('sizes', i, 'Size removed')} />)}
            <AddRow label="Add a size" onClick={() => setEnt({ kind: 'size', index: null, size: sizeDraft() })} />
            <div className="sgrp">Brands</div>
            {activeMember.brands.map((e, i) => <EntryRow key={'b' + i} title={brandTitle(e)} sub={brandSub(e)} disabled={busy} onEdit={() => setEnt({ kind: 'brand', index: i, brand: brandDraft(e) })} onRemove={() => void removeEntry('brands', i, 'Brand removed')} />)}
            <AddRow label="Add a brand" onClick={() => setEnt({ kind: 'brand', index: null, brand: brandDraft() })} />
            <div className="sgrp">Budgets</div>
            {activeMember.budgetRules.map((e, i) => <EntryRow key={'u' + i} title={budgetTitle(e)} sub={budgetSub(e, activeMember.defaultCurrency || 'USD')} disabled={busy} onEdit={() => setEnt({ kind: 'budget', index: i, budget: budgetDraft(e) })} onRemove={() => void removeEntry('budgetRules', i, 'Budget removed')} />)}
            <AddRow label="Add a budget" onClick={() => setEnt({ kind: 'budget', index: null, budget: budgetDraft() })} />
          </div>}

          {/* INSPIRATIONS */}
          {page === 'insp' && <div>
            <p className="secs" style={{ margin: '0 0 12px' }}>Outfits you love, each for the occasions you'd wear it to. Every Generate for that occasion follows them.</p>
            <div className="insg">
              {inspirations.map((x) => <div className="cell" key={x.id}><button type="button" className="insT" aria-label={'Inspiration: ' + occText(tagsOf(x))} onClick={() => setInspOpen(x.id)}>{x.mediaId ? <Photo id={x.mediaId} w={400} alt="" /> : <Icon name="image" size={22} />}</button><span className="cap"><span>{occText(tagsOf(x))}</span></span></div>)}
              {Array.from({ length: inspAdding }, (_, i) => <div className="cell" key={'adding-' + i}><AiWorking className="insT" label="Reading the photo" /><span className="cap" aria-hidden="true">&nbsp;</span></div>)}
              <div className="cell"><label className="insT add" aria-label="Add an inspiration photo"><Icon name="plus" size={22} width={1.5} /><input type="file" accept="image/*" multiple hidden onChange={(e) => { void addInspirations(e.target.files); e.target.value = ''; }} /></label><span className="cap"><span>Add a photo</span></span></div>
            </div>
          </div>}

          {/* REFERENCE PHOTOS: no box, the same grid and add tile as Inspirations */}
          {page === 'ref' && <div>
            <p className="secs" style={{ margin: '0 0 12px' }}>Try-ons use these to keep {activeMember.displayName}&apos;s face the same. Without one, try-ons use a mannequin. Clear, front-facing photos work best, up to three. Photos are stored privately.</p>
            <div className="insg">
              {activeMember.referenceMedia.map((m) => <div className="cell" key={m.id}><span className="insT"><SafeImage src={mediaUrl(m.id, 400)} lazy alt="Reference photo" /></span></div>)}
              {busy && <div className="cell"><AiWorking className="insT" label="Uploading the photo" /></div>}
              <div className="cell"><label className="insT add" aria-label="Add a reference photo"><Icon name="plus" size={22} width={1.5} /><input type="file" accept="image/*" disabled={busy} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleUploadRefPhoto(f); e.target.value = ''; }} /></label><span className="cap"><span>Add a photo</span></span></div>
            </div>
          </div>}

        </div>
    </Overlay>
    {editSc && <Overlay full title={editSc.id ? 'Edit occasion' : 'Add occasion'} onClose={() => { setEditSc(null); setScError(null); }} save={() => void saveScenario()} saveLabel={editSc.id ? 'Save' : 'Add'} disabled={busy || !editSc.name.trim()}>
      <label className="fld"><small>Name</small><input value={editSc.name} autoFocus={!editSc.id} placeholder="Italy summer trip" autoComplete="off" onChange={(e) => setEditSc({ ...editSc, name: e.target.value })} /></label>
      <label className="fld"><small>Times an item can repeat</small><input type="number" inputMode="numeric" value={editSc.repeatCap} onChange={(e) => setEditSc({ ...editSc, repeatCap: Number(e.target.value) })} /></label>
      <label className="fld"><small>What it&apos;s for</small><input value={editSc.brief} placeholder="Dress code, or who it's with" autoComplete="off" onChange={(e) => setEditSc({ ...editSc, brief: e.target.value })} /></label>
      <FieldMessage>{scError}</FieldMessage>
    </Overlay>}
    {ruleEdit && <Overlay full title={ruleEdit.id ? 'Edit rule' : 'Add a rule'} onClose={() => { setRuleEdit(null); setRuleError(null); }} save={() => void saveRule()} saveLabel={ruleEdit.id ? 'Save' : 'Add'} disabled={busy || ruleEdit.text.trim().length < 3}>
      <label className="fld"><small>Rule</small><textarea rows={4} value={ruleEdit.text} autoFocus placeholder="No sneakers with shorts" onChange={(e) => setRuleEdit({ ...ruleEdit, text: e.target.value })} /></label>
      <FieldMessage>{ruleError}</FieldMessage>
    </Overlay>}
    {ent && <EntryPage ent={ent} currency={activeMember.defaultCurrency || 'USD'} busy={busy} error={entError} onChange={setEnt} onSave={() => void saveEntry()} onClose={() => { setEnt(null); setEntError(null); }} />}
    {addingMember && <Overlay full title="Add family member" onClose={() => setAddingMember(false)} save={() => void handleAddMember()} saveLabel="Add" disabled={busy || !newMemberName.trim()}>
      <label className="fld"><small>Name</small><input value={newMemberName} autoFocus placeholder="Their name" autoComplete="off" onChange={(e) => setNewMemberName(e.target.value)} /></label>
      <FieldMessage>{error}</FieldMessage>
    </Overlay>}
    {archiveConfirm && <Overlay title={'Archive ' + activeMember.displayName + "'s profile?"} onClose={() => setArchiveConfirm(false)}>
      <p className="secs" style={{ margin: '0 0 12px' }}>{activeMember.displayName} leaves the profile picker. Their wardrobe and history stay, and you can restore them from People.</p>
      <div className="btns"><button type="button" className="btn" disabled={busy} onClick={async () => { setBusy(true); setError(null); try { const r = await fetch('/api/users/' + activeMember.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: false }) }); const j = (await r.json().catch(() => ({}))) as { error?: string }; if (!r.ok) throw new Error(j.error || 'Could not archive the profile.'); setArchiveConfirm(false); onSelectMember(members.find((m) => m.isActive && m.id !== activeMember.id)!.id); } catch (e) { setError(e instanceof Error ? e.message : 'Could not archive the profile.'); } finally { setBusy(false); } }}>Archive</button></div>
    </Overlay>}
    {msg && <div className={'toast' + (undo ? '' : ' solo')} role="status">{msg}{undo && <button type="button" onClick={undo}>Undo</button>}</div>}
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

const PAGE_TITLES = { rules: 'Rules', prof: 'Profile and limits', insp: 'Inspirations', learn: "What I've learned", share: 'Share from iPhone', occ: 'Occasions', sbb: 'Sizes, brands and budgets', ref: 'Reference photos', people: 'People' } as const;

function SetRow({ icon, title, sub, onClick }: { icon: IconName; title: string; sub: string; onClick: () => void }) {
  return <button type="button" className="srw" onClick={onClick}><Icon name={icon} size={20} /><span className="t">{title}<small>{sub}</small></span><span className="chev"><Icon name="back" size={16} /></span></button>;
}

function EntryRow({ title, sub, rule, disabled, onEdit, onRemove }: { title: string; sub: string; rule?: boolean; disabled?: boolean; onEdit: () => void; onRemove: () => void }) {
  return <div className={rule ? 'orw rule' : 'orw'}><div><b>{title}</b>{sub && <small>{sub}</small>}</div><span className="ras">
    <button type="button" className="ra" disabled={disabled} aria-label={'Edit ' + title} onClick={onEdit}><Icon name="pen" size={17} /><small>Edit</small></button>
    <button type="button" className="ra" disabled={disabled} aria-label={'Remove ' + title} onClick={onRemove}><Icon name="x" size={17} /><small>Remove</small></button>
  </span></div>;
}
function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="mrow add" onClick={onClick}><Icon name="plus" size={20} />{label}</button>;
}
type EntState = { kind: 'size' | 'brand' | 'budget'; index: number | null; size?: SizeDraft; brand?: BrandDraft; budget?: BudgetDraft };
/** Add or edit one size, brand or budget on a full page: chips for the finite lists, one field per line for the rest. */
function EntryPage({ ent, currency, busy, error, onChange, onSave, onClose }: { ent: EntState; currency: string; busy: boolean; error: string | null; onChange: (e: EntState) => void; onSave: () => void; onClose: () => void }) {
  const edit = ent.index !== null;
  const title = { size: edit ? 'Edit size' : 'Add a size', brand: edit ? 'Edit brand' : 'Add a brand', budget: edit ? 'Edit budget' : 'Add a budget' }[ent.kind];
  const ok = ent.kind === 'size' ? sizeOk(ent.size!) : ent.kind === 'brand' ? brandOk(ent.brand!) : budgetOk(ent.budget!);
  const field = (label: string, value: string, set: (v: string) => void, placeholder: string, extra: { type?: string; inputMode?: 'decimal' | 'url'; autoFocus?: boolean } = {}) => <label className="fld"><small>{label}</small><input value={value} placeholder={placeholder} autoComplete="off" {...extra} onChange={(e) => set(e.target.value)} /></label>;
  return <Overlay full title={title} onClose={onClose} save={onSave} saveLabel={edit ? 'Save' : 'Add'} disabled={busy || !ok}>
    {ent.kind === 'size' && (() => { const d = ent.size!, set = (p: Partial<SizeDraft>) => onChange({ ...ent, size: { ...d, ...p } }); return <>
      <div className="lbl" style={{ marginTop: 0 }}>Category</div>
      <div className="wrap">{GARMENT_CATEGORIES.map((c) => <Chip key={c} on={d.category === c} onClick={() => set({ category: c })}>{c}</Chip>)}</div>
      <div style={{ height: 14 }} />
      {field('Size', d.size, (v) => set({ size: v }), '3T, 10 W or M')}
      {field('Fit', d.fit, (v) => set({ fit: v }), 'Slim, regular or relaxed')}
      {field('Notes', d.notes, (v) => set({ notes: v }), 'Runs big, size down')}
    </>; })()}
    {ent.kind === 'brand' && (() => { const d = ent.brand!, set = (p: Partial<BrandDraft>) => onChange({ ...ent, brand: { ...d, ...p } }); return <>
      {field('Brand', d.name, (v) => set({ name: v }), 'Uniqlo', { autoFocus: !edit })}
      <div className="lbl">Use it as</div>
      <div className="wrap"><Chip on={!d.avoid} onClick={() => set({ avoid: false })}>Favourite</Chip><Chip on={d.avoid} onClick={() => set({ avoid: true })}>Avoid</Chip></div>
      <div className="lbl">For</div>
      <div className="wrap"><Chip on={!d.categories.length} onClick={() => set({ categories: [] })}>Any item</Chip>{GARMENT_CATEGORIES.map((c) => <Chip key={c} on={d.categories.includes(c)} onClick={() => set({ categories: d.categories.includes(c) ? d.categories.filter((x) => x !== c) : [...d.categories, c] })}>{c}</Chip>)}</div>
      <div style={{ height: 14 }} />
      {field('Link', d.url, (v) => set({ url: v }), 'https://www.uniqlo.com', { type: 'url', inputMode: 'url' })}
      {field('Notes', d.notes, (v) => set({ notes: v }), 'Fits true to size')}
    </>; })()}
    {ent.kind === 'budget' && (() => { const d = ent.budget!, set = (p: Partial<BudgetDraft>) => onChange({ ...ent, budget: { ...d, ...p } }); return <>
      <div className="lbl" style={{ marginTop: 0 }}>Applies to</div>
      <div className="wrap">{BUDGET_SCOPES.map((sc) => <Chip key={sc} on={d.scope === sc} onClick={() => set({ scope: sc })}>{scopeLabel(sc)}</Chip>)}</div>
      {d.scope === 'Per category' && <><div className="lbl">Category</div><div className="wrap">{GARMENT_CATEGORIES.map((c) => <Chip key={c} on={d.category === c} onClick={() => set({ category: d.category === c ? '' : c })}>{c}</Chip>)}</div></>}
      <div style={{ height: 14 }} />
      {field(`Most to spend (${currency})`, d.max, (v) => set({ max: v }), '200', { inputMode: 'decimal' })}
      {field('Notes', d.notes, (v) => set({ notes: v }), 'Counts kept items only')}
    </>; })()}
    <FieldMessage>{error}</FieldMessage>
  </Overlay>;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
