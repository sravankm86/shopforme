// @ts-nocheck
import React, {useEffect, useState} from 'react';
import {initializeBlock, useBase, useRecords, useColorScheme} from '@airtable/blocks/interface/ui';
import {STORE, tableIn, fieldIn, str, val, owners, mine, scopedKey} from './lib/scope';

const h = React.createElement, Fragment = React.Fragment;
const ICONS = ['🏠','💼','⚽','🎩','🎉','🏋️','🥾','✈️','👪','🎊','🎈','🧸','🛝','🚶','🎒','👔','👟','🧥'];
const CATS = ['Shirts','Sweaters','Pants','Shorts','Outerwear','One-pieces','Sets','Shoes','Accessories'];
const SIZE_ROWS = [['Shirts','Tops'],['Pants','Bottoms'],['Shoes','Shoes']];

function raised(dark, on=false) { return {border:0, borderRadius:16, background: dark?'#2C2C2E':'#FFF', color: dark?'#F5F5F7':'#1D1D1F', boxShadow: on ? '0 0 0 2px #1971CE, 0 4px 10px #0002' : (dark?'0 3px 10px #0008':'0 3px 10px #0002')}; }
function parseList(text, unsetDefault) {
    if (text == null) return unsetDefault;
    if (text === '') return [];
    try { const v = JSON.parse(text); return Array.isArray(v) ? v.map(String) : []; } catch { return String(text).split(',').map(s=>s.trim()).filter(Boolean); }
}

async function safeUpdate(table, id, fields, onErr) {
    try {
        if (!table.hasPermissionToUpdateRecords([{id, fields}])) throw Error(`No permission to update ${table.name}.`);
        await table.updateRecordAsync(id, fields);
        onErr('');
    } catch (e) { onErr(e?.message || `Unable to update ${table.name}.`); }
}

async function safeCreate(table, fields, onErr) {
    try {
        if (!table.hasPermissionToCreateRecords([{fields}])) throw Error(`No permission to create in ${table.name}.`);
        await table.createRecordAsync(fields);
        onErr('');
    } catch (e) { onErr(e?.message || `Unable to create in ${table.name}.`); }
}

function App() {
    const base = useBase();
    const tables = {
        users: tableIn(base,'Users'), config: tableIn(base,'Config'), scenarios: tableIn(base,'Dressing Scenarios'),
        terms: tableIn(base,'Terms'), sizes: tableIn(base,'Sizes'), brands: tableIn(base,'Brands'),
        budget: tableIn(base,'Budget Rules'), wardrobe: tableIn(base,'My Wardrobe'), outfits: tableIn(base,'Outfits')
    };
    if (!tables.users || !tables.config || !tables.scenarios) return <div className="p-4 text-sm">Settings setup is incomplete.</div>;
    return <SettingsApp tables={tables} />;
}

function SettingsApp({tables}) {
    const users = useRecords(tables.users);
    const {colorScheme} = useColorScheme();
    const dark = colorScheme === 'dark';
    const bg = dark ? '#111113' : '#FAFAF8', ink = dark ? '#F5F5F7' : '#1D1D1F';
    const keyF = fieldIn(tables.users,'User key'), activeF = fieldIn(tables.users,'Active');
    const members = users.map(r => ({id:r.id, name:r.name, key:str(r,keyF), active:!!activeF && !!r.getCellValue(activeF), record:r})).filter(u => u.active && u.key);
    const [id, setId] = useState(() => { try { return localStorage.getItem(STORE) || ''; } catch { return ''; } });
    const [pick, setPick] = useState(false);
    const member = members.find(u => u.id === id);
    const choose = (v) => { setId(v); setPick(false); try { localStorage.setItem(STORE, v); } catch {} };
    return <div style={{background:bg, color:ink, minHeight:'100vh', fontFamily:'-apple-system,BlinkMacSystemFont,sans-serif'}}>
        {(pick || !member) && <div style={{maxWidth:440, margin:'0 auto', padding:'8px 16px'}}>{members.map(u => <button key={u.id} type="button" onClick={()=>choose(u.id)} style={{...raised(dark,u.id===id), width:'100%', minHeight:44, marginBottom:6, textAlign:'left', padding:'0 12px'}}>{u.name}</button>)}</div>}
        {member ? <PersonSettings key={member.id} tables={tables} user={member} dark={dark} members={members} pick={pick} setPick={setPick} /> : <p style={{textAlign:'center', padding:40}}>Choose a family member to edit their settings.</p>}
    </div>;
}

function PersonSettings({tables, user, dark, members, pick, setPick}) {
    const config = useRecords(tables.config), scenarios = useRecords(tables.scenarios), terms = tables.terms ? useRecords(tables.terms) : [];
    const sizes = tables.sizes ? useRecords(tables.sizes) : [], brands = tables.brands ? useRecords(tables.brands) : [];
    const budget = tables.budget ? useRecords(tables.budget) : [], wardrobe = tables.wardrobe ? useRecords(tables.wardrobe) : [];
    const outfits = tables.outfits ? useRecords(tables.outfits) : [];
    const scopedCfg = config.filter(r => owners(tables.config,r).length===1 && owners(tables.config,r)[0]===user.id);
    const cfgRow = (key) => scopedCfg.find(r => str(r, fieldIn(tables.config,'Key')) === key);
    const cfgVal = (key) => str(cfgRow(key), fieldIn(tables.config,'Value'));
    const [open, setOpen] = useState({scenarios:true}), [err, setErr] = useState('');
    const toggle = (k) => setOpen(s => ({...s, [k]: !s[k]}));
    const sub = dark ? '#A1A1A6' : '#6E6E73';
    const card = {...raised(dark), padding:14, marginBottom:12};
    const writeCfg = async (key, value) => {
        const row = cfgRow(key), fields = {Key:key, Value:String(value), Users:[{id:user.id}], 'Scoped key': scopedKey(user.key, key)};
        if (row) await safeUpdate(tables.config, row.id, {Value:String(value)}, setErr);
        else await safeCreate(tables.config, fields, setErr);
    };
    const relationship = cfgVal('relationship'), location = cfgVal('home_location'), units = cfgVal('units');
    const photosRow = cfgRow('person_reference_photos');
    const photos = photosRow && fieldIn(tables.config,'Reference photos') ? (photosRow.getCellValue(fieldIn(tables.config,'Reference photos')) || []) : [];
    const overallRaw = cfgVal('outfit_repeat_cap_overall'), exemptRow = cfgRow('outfit_repeat_cap_exempt_categories');
    const overall = overallRaw ? Number(overallRaw) || 5 : 5;
    const exempt = parseList(exemptRow ? cfgVal('outfit_repeat_cap_exempt_categories') : null, ['Shoes']);
    const myScenarios = scenarios.filter(r => mine(tables.scenarios, r, user.id));
    const myWardrobe = wardrobe.filter(r => mine(tables.wardrobe, r, user.id));
    const myOutfits = outfits.filter(r => owners(tables.outfits, r).length===1 && owners(tables.outfits, r)[0]===user.id);
    const cats = Array.from(new Set([...CATS, ...myWardrobe.map(r => str(r, fieldIn(tables.wardrobe,'Category'))).filter(Boolean)]));
    return <div style={{maxWidth:440, margin:'0 auto', padding:'0 16px 40px'}}>
        <header style={{padding:'14px 0 8px', display:'flex', alignItems:'center', gap:10}}>
            <span style={{width:36,height:36,borderRadius:999,display:'flex',alignItems:'center',justifyContent:'center',background:dark?'#555':'#E7E3DE',fontWeight:700}}>{user.name?.[0]?.toUpperCase() || '?'}</span>
            <div style={{flex:1, minWidth:0}}>
                <div style={{fontWeight:700}}>{user.name}</div>
                <div style={{fontSize:12, opacity:.7}}>{relationship || 'relationship default'}</div>
            </div>
            <button type="button" onClick={()=>setPick(!pick)} style={{...raised(dark), minHeight:44, padding:'0 12px'}}>Switch person</button>
        </header>
        {err && <p role="alert" style={{...card, color:'#D70015', fontSize:13}}>{err}</p>}
        <p style={{fontSize:12, color:sub, margin:'0 0 12px'}}>values marked default until you set them</p>
        <ScenariosCard {...{tables,user,dark,card,sub,open:open.scenarios,toggle,myScenarios,myWardrobe,myOutfits,terms,setErr}} />
        <Fold title="Profile" summary={[user.name, relationship || 'relationship default', location || 'location default', units || 'units default'].join(' · ')} open={!!open.profile} onToggle={()=>toggle('profile')} card={card}>
            <TextSave label="Name" value={user.name} onSave={(v)=>safeUpdate(tables.users, user.id, {Name:v}, setErr)} />
            <TextSave label="Relationship" value={relationship} placeholder="default" onSave={(v)=>writeCfg('relationship', v)} />
            <TextSave label="Location" value={location} placeholder="default" onSave={(v)=>writeCfg('home_location', v)} />
            <label style={{fontSize:13,color:sub}}>Temperature unit
                <select value={units || ''} onChange={e=>writeCfg('units', e.target.value)} style={{display:'block', width:'100%', minHeight:44, marginTop:4}}>
                    <option value="">default</option><option value="F">F</option><option value="C">C</option>
                </select>
            </label>
        </Fold>
        <Fold title="Reference photos" summary={photos.length >= 3 ? photos.length+' added · try-ons ready' : photos.length+' added · '+(3-photos.length)+' more for try-ons'} open={!!open.photos} onToggle={()=>toggle('photos')} card={card}>
            <p style={{margin:'0 0 8px'}}>{photos.length >= 3 ? photos.length+' added · try-ons ready' : photos.length+' added · '+(3-photos.length)+' more for try-ons'}</p>
            <p style={{fontSize:13, color:sub}}>only for your try-ons, never shared</p>
            <PhotoAdd table={tables.config} row={photosRow} setErr={setErr} />
        </Fold>
        <Fold title="Usual sizes" summary={SIZE_ROWS.map(([cat,label])=>{ const row=sizes.find(r=>mine(tables.sizes,r,user.id)&&str(r,fieldIn(tables.sizes,'Category'))===cat); return label+' · '+(str(row, fieldIn(tables.sizes,'Current size'))||'default'); }).join(' · ')} open={!!open.sizes} onToggle={()=>toggle('sizes')} card={card}>
            <p style={{fontSize:13,color:sub}}>These are your usual sizes, one per category — brand size is inferred at use time from your kept pieces.</p>
            {SIZE_ROWS.map(([cat,label]) => <SizeRow key={cat} {...{tables,user,sizes,cat,label,setErr}} />)}
        </Fold>
        <Fold title="Favourite brands" summary={brands.filter(r=>mine(tables.brands,r,user.id)&&fieldIn(tables.brands,'Favourite')&&r.getCellValue(fieldIn(tables.brands,'Favourite'))).map(r=>r.name).join(', ') || 'none yet'} open={!!open.brands} onToggle={()=>toggle('brands')} card={card}>
            <BrandChips {...{tables,user,brands,dark,setErr}} />
        </Fold>
        <Fold title="Outfit limits (global)" summary={'≤'+overall+' overall · exempt: '+(exempt.length?exempt.join(', '):'none')} open={!!open.limits} onToggle={()=>toggle('limits')} card={card}>
            <Stepper label={'Overall repeat cap'+(overallRaw?'':' · default')} value={overall} onChange={n=>writeCfg('outfit_repeat_cap_overall', n)} />
            <div style={{fontSize:13, color:sub, margin:'8px 0'}}>Exempt from repeat caps{exemptRow?'':' · default'}</div>
            <div style={{display:'flex', flexWrap:'wrap', gap:6}}>{cats.map(c => <button key={c} type="button" aria-pressed={exempt.includes(c)} onClick={()=>{ const next = exempt.includes(c)?exempt.filter(x=>x!==c):[...exempt,c]; writeCfg('outfit_repeat_cap_exempt_categories', JSON.stringify(next)); }} style={{...raised(dark, exempt.includes(c)), minHeight:36, padding:'0 10px'}}>{c}</button>)}</div>
            {!exempt.length && <p>exempt: none</p>}
            <p style={{fontSize:13, color:sub}}>Scenario preference is strict — generation builds fewer and reports the shortfall rather than break a tag or cap.</p>
        </Fold>
        <Fold title="Budget" summary={budget.filter(r=>{const o=owners(tables.budget,r);return o.length===1&&o[0]===user.id;}).map(r=>str(r,fieldIn(tables.budget,'Scope'))+' '+(val(r,fieldIn(tables.budget,'Limit'))??'default')).join(' · ') || 'default'} open={!!open.budget} onToggle={()=>toggle('budget')} card={card}>
            <BudgetRows {...{tables,user,budget,setErr}} />
            <p style={{fontSize:13,color:sub}}>Price stays a pass/fail gate in discovery, never a quality factor.</p>
        </Fold>
        <Fold title="People" summary={members.length+' active · add or deactivate'} open={!!open.people} onToggle={()=>toggle('people')} card={card}>
            <PeopleCard {...{tables,user,members,dark,sub,setErr}} />
        </Fold>
    </div>;
}

function Fold({title, summary, open, onToggle, card, children}) {
    return <section style={card}>
        <button type="button" onClick={onToggle} style={{width:'100%', textAlign:'left', background:'none', border:0, color:'inherit', minHeight:44, padding:0}}>
            <div style={{fontWeight:700}}>{title}</div>
            {!open && <div style={{fontSize:13, opacity:.7, marginTop:4}}>{summary}</div>}
        </button>
        {open && <div style={{marginTop:10}}>{children}</div>}
    </section>;
}

function TextSave({label, value, onSave, placeholder}) {
    const [v, setV] = useState(value || '');
    useEffect(()=>setV(value||''), [value]);
    return <label style={{display:'block', fontSize:13, marginBottom:8}}>{label}
        <input value={v} placeholder={placeholder} onChange={e=>setV(e.target.value)} onBlur={()=>{ if (v !== (value||'')) onSave(v); }} style={{display:'block', width:'100%', minHeight:44, marginTop:4, boxSizing:'border-box'}} />
    </label>;
}

function Stepper({label, value, onChange}) {
    return <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', minHeight:44}}>
        <span>{label}</span>
        <span><button type="button" onClick={()=>onChange(Math.max(1, value-1))} style={{minWidth:44, minHeight:44}}>−</button><strong>{value}</strong><button type="button" onClick={()=>onChange(value+1)} style={{minWidth:44, minHeight:44}}>+</button></span>
    </div>;
}

function PhotoAdd({table, row, setErr}) {
    if (!row) return <p>No person_reference_photos row yet.</p>;
    const field = fieldIn(table, 'Reference photos');
    return <input type="file" accept="image/*" onChange={async (e) => {
        const file = e.target.files?.[0]; if (!file || !field) return;
        try {
            if (!table.hasPermissionToUploadAttachmentBlobs?.(row.id, field)) throw Error('No permission to upload reference photo.');
            await table.uploadAttachmentBlobsToRecordAsync(row.id, field, [{blob:file, filename:file.name}]);
            setErr('');
        } catch (ex) { setErr(ex?.message || 'Unable to upload reference photo.'); }
    }} />;
}

function SizeRow({tables, user, sizes, cat, label, setErr}) {
    const row = sizes.find(r => mine(tables.sizes, r, user.id) && str(r, fieldIn(tables.sizes,'Category'))===cat);
    const current = str(row, fieldIn(tables.sizes,'Current size'));
    return <TextSave label={label+' — usual size · '+(current || 'default')} value={current} placeholder="default" onSave={async (v) => {
        const fields = {Category:cat, 'Current size':v, Users:[{id:user.id}], 'Scoped key': scopedKey(user.key, cat)};
        if (row) await safeUpdate(tables.sizes, row.id, {'Current size':v}, setErr);
        else await safeCreate(tables.sizes, fields, setErr);
    }} />;
}

function BrandChips({tables, user, brands, dark, setErr}) {
    const mineBrands = brands.filter(r => mine(tables.brands, r, user.id));
    const fav = fieldIn(tables.brands, 'Favourite');
    const [name, setName] = useState('');
    return <>
        <div style={{display:'flex', flexWrap:'wrap', gap:6}}>{mineBrands.filter(r => fav && r.getCellValue(fav)).map(r => <button key={r.id} type="button" onClick={()=>safeUpdate(tables.brands, r.id, {Favourite:false}, setErr)} style={{...raised(dark,true), minHeight:36, padding:'0 10px'}}>{r.name} ×</button>)}</div>
        <div style={{display:'flex', gap:8, marginTop:8}}>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="Add favourite brand" style={{flex:1, minHeight:44}} />
            <button type="button" onClick={async()=>{ const n=name.trim(); if(!n) return; const existing=mineBrands.find(r=>r.name.toLowerCase()===n.toLowerCase()); if(existing) await safeUpdate(tables.brands, existing.id, {Favourite:true}, setErr); else await safeCreate(tables.brands, {Brand:n, Favourite:true, Users:[{id:user.id}], 'Scoped key':scopedKey(user.key,n)}, setErr); setName(''); }} style={{minHeight:44, padding:'0 12px'}}>Add</button>
        </div>
    </>;
}

function BudgetRows({tables, user, budget, setErr}) {
    const rows = budget.filter(r => owners(tables.budget, r).length===1 && owners(tables.budget, r)[0]===user.id);
    const find = (scope, cat='') => rows.find(r => str(r, fieldIn(tables.budget,'Scope'))===scope && str(r, fieldIn(tables.budget,'Category'))===cat);
    const save = async (scope, cat, limit) => {
        const row = find(scope, cat), n = limit === '' ? null : Number(limit);
        const fields = {Rule: scope+(cat?' '+cat:''), Scope:{name:scope}, Category:cat, Limit:n, Users:[{id:user.id}], 'Scoped key': scopedKey(user.key, scope+(cat?' '+cat:''))};
        if (row) await safeUpdate(tables.budget, row.id, {Limit:n}, setErr);
        else await safeCreate(tables.budget, fields, setErr);
    };
    return <>
        {[['Annual',''],['Per item','']].map(([scope,cat]) => <TextSave key={scope} label={scope+(find(scope,cat)?'':' · default')} value={find(scope,cat)?String(val(find(scope,cat), fieldIn(tables.budget,'Limit'))??''):''} onSave={v=>save(scope,cat,v)} />)}
        {CATS.map(cat => <TextSave key={cat} label={'Per category · '+cat+(find('Per category',cat)?'':' · default')} value={find('Per category',cat)?String(val(find('Per category',cat), fieldIn(tables.budget,'Limit'))??''):''} onSave={v=>save('Per category',cat,v)} />)}
    </>;
}

function PeopleCard({tables, user, members, dark, sub, setErr}) {
    const [name, setName] = useState(''), [confirm, setConfirm] = useState(null);
    return <>
        <p style={{fontSize:13,color:sub}}>Add a person with job 12 (jobs/12-add-person.md). User key stays immutable.</p>
        {members.map(m => <div key={m.id} style={{display:'flex', justifyContent:'space-between', alignItems:'center', minHeight:44}}>
            <span>{m.name}<span style={{display:'block', fontSize:12, color:sub}}>{m.key}</span></span>
            {m.id !== user.id && <button type="button" onClick={()=>setConfirm(m)}>Deactivate</button>}
        </div>)}
        <div style={{display:'flex', gap:8, marginTop:8}}>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="New person name" style={{flex:1, minHeight:44}} />
            <button type="button" onClick={async()=>{
                const n=name.trim(); if(!n) return;
                const key = n.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') + '-' + Math.random().toString(36).slice(2,8);
                await safeCreate(tables.users, {Name:n, 'User key':key, Active:true}, setErr);
                setName('');
            }} style={{minHeight:44, padding:'0 12px'}}>Add person</button>
        </div>
        {confirm && <div style={{...raised(dark), padding:12, marginTop:8}}>Deactivate {confirm.name}? They leave the picker. History stays.
            <div style={{display:'flex', gap:8, marginTop:8}}><button type="button" onClick={async()=>{ await safeUpdate(tables.users, confirm.id, {Active:false}, setErr); setConfirm(null); }}>Confirm</button><button type="button" onClick={()=>setConfirm(null)}>Cancel</button></div>
        </div>}
        <p style={{fontSize:12, color:sub}}>Current User key (read-only): {user.key}</p>
    </>;
}

function scenarioField(table, r, names, fallback='') {
    for (const n of names) {
        const f = fieldIn(table, n);
        if (!f) continue;
        const v = val(r, f);
        if (typeof v === 'number' || typeof v === 'boolean') return v;
        const s = str(r, f);
        if (s) return s;
    }
    return fallback;
}

function keptPiece(table, r) {
    const status = str(r, fieldIn(table, 'Status'));
    return !status || status === 'Kept' || (status === 'Unconfirmed' && str(r, fieldIn(table, 'Acquisition status')) === 'Ordered');
}

function pieceTags(table, r) {
    const f = fieldIn(table, 'Scenario preference');
    return f ? ((r.getCellValue(f) || []) as any[]).map(x => x.name || x) : [];
}

export function feasibilityHint(wardrobeTable, pieces, occ, cap, target) {
    const slots = [['Pants','pants'],['Shorts','shorts'],['Shirts','shirts'],['Sweaters','sweaters'],['Shoes','shoes'],['Outerwear','outerwear']];
    let worst = null;
    for (const [cat, word] of slots) {
        const n = pieces.filter(p => keptPiece(wardrobeTable, p) && str(p, fieldIn(wardrobeTable,'Category')) === cat && pieceTags(wardrobeTable, p).includes(occ)).length;
        if (!n) continue;
        const max = n * cap;
        if (max < target && (!worst || max < worst.max)) worst = {n, word, max};
    }
    if (!worst) {
        const any = pieces.some(p => keptPiece(wardrobeTable, p) && pieceTags(wardrobeTable, p).includes(occ));
        return any ? 'Tagged pieces can cover this target at the current cap.' : 'No tagged eligible pieces for this scenario yet.';
    }
    return worst.n+' eligible '+worst.word+' × cap '+cap+' = max '+worst.max+' of '+target+' — tag more '+occ.toLowerCase()+' '+worst.word+' or lower target.';
}

function liveOutfitCount(outfitsTable, outfits, scenarioId, occ) {
    if (!outfitsTable) return 0;
    return outfits.filter(o => {
        if (fieldIn(outfitsTable,'Reject') && o.getCellValue(fieldIn(outfitsTable,'Reject'))) return false;
        if (fieldIn(outfitsTable,'Retired') && o.getCellValue(fieldIn(outfitsTable,'Retired'))) return false;
        const picks = fieldIn(outfitsTable,'Shopping picks');
        if (picks && ((o.getCellValue(picks) || []) as any[]).length) return false;
        const links = fieldIn(outfitsTable,'Dressing Scenarios') ? ((o.getCellValue(fieldIn(outfitsTable,'Dressing Scenarios')) || []) as any[]) : [];
        if (links.some(l => (l.id || l) === scenarioId)) return true;
        return str(o, fieldIn(outfitsTable,'Occasion')) === occ;
    }).length;
}

function ScenariosCard({tables, user, dark, card, sub, open, toggle, myScenarios, myWardrobe, myOutfits, terms, setErr}) {
    const table = tables.scenarios;
    const archivedF = fieldIn(table,'Archived'), sortF = fieldIn(table,'Sort order');
    const live = myScenarios.filter(r => !(archivedF && r.getCellValue(archivedF))).sort((a,b)=>(Number(scenarioField(table,a,['Sort order'],0))||0)-(Number(scenarioField(table,b,['Sort order'],0))||0));
    const archived = myScenarios.filter(r => archivedF && r.getCellValue(archivedF));
    const [adding, setAdding] = useState(false), [showArchived, setShowArchived] = useState(false), [confirm, setConfirm] = useState(null);
    const write = async (r, fields) => safeUpdate(table, r.id, fields, setErr);
    const reorder = async (from, to) => {
        const next = [...live]; const [moved] = next.splice(from,1); next.splice(to,0,moved);
        for (let i=0;i<next.length;i++) if (sortF) await write(next[i], {[sortF.id]: i+1});
    };
    return <section style={card}>
        <button type="button" onClick={()=>toggle('scenarios')} style={{width:'100%', textAlign:'left', background:'none', border:0, color:'inherit', minHeight:44, padding:0}}>
            <div style={{fontWeight:700}}>Scenarios</div>
            {!open && <div style={{fontSize:13, opacity:.7}}>{live.length} active</div>}
        </button>
        {open && <>
            {live.map((r,i) => <ScenarioRow key={r.id} {...{tables,table,user,r,dark,sub,myWardrobe,myOutfits,write,i,count:live.length,reorder,onArchive:()=>setConfirm(r)}} />)}
            {!adding ? <button type="button" onClick={()=>setAdding(true)} style={{...raised(dark), width:'100%', minHeight:44, marginTop:8}}>+ Add scenario</button> : <AddScenario {...{tables,user,terms,dark,setErr,onDone:()=>setAdding(false), nextSort: live.length+1}} />}
            <button type="button" onClick={()=>setShowArchived(!showArchived)} style={{marginTop:10, background:'none', border:0, color:sub}}>Archived ({archived.length})</button>
            {showArchived && archived.map(r => <div key={r.id} style={{...raised(dark), padding:10, marginTop:8, display:'flex', justifyContent:'space-between'}}><span>{str(r, fieldIn(table,'Icon'))} {r.name}</span><button type="button" onClick={()=>write(r, {Archived:false, Active:true})}>Unarchive</button></div>)}
            {confirm && <div style={{...raised(dark), padding:12, marginTop:8}}>Archive {confirm.name}? Looks and locked history stay. Nothing is deleted.
                <div style={{display:'flex', gap:8, marginTop:8}}><button type="button" onClick={async()=>{ await write(confirm,{Archived:true, Active:false}); setConfirm(null); }}>Archive</button><button type="button" onClick={()=>setConfirm(null)}>Cancel</button></div>
            </div>}
        </>}
    </section>;
}

function ScenarioRow({tables, table, user, r, dark, sub, myWardrobe, myOutfits, write, i, count, reorder, onArchive}) {
    const name = r.name, icon = scenarioField(table, r, ['Icon'], '◇');
    const targetField = fieldIn(table,'Target outfits') || fieldIn(table,'Outfit target');
    const capField = fieldIn(table,'Repeat cap');
    const targetSet = !!(targetField && val(r, targetField) != null && val(r, targetField) !== '');
    const capSet = !!(capField && val(r, capField) != null && val(r, capField) !== '');
    const target = Number(scenarioField(table, r, ['Target outfits','Outfit target'], 15)) || 15;
    const cap = Number(scenarioField(table, r, ['Repeat cap'], 3)) || 3;
    const activeF = fieldIn(table,'Active');
    const active = activeF ? (val(r, activeF) == null ? str(r, fieldIn(table,'Scenario status')) !== 'Past' : !!r.getCellValue(activeF)) : str(r, fieldIn(table,'Scenario status')) === 'Active';
    const occ = str(r, fieldIn(table,'Occasion')) || name;
    const looks = liveOutfitCount(tables.outfits, myOutfits, r.id, occ);
    const hint = tables.wardrobe ? feasibilityHint(tables.wardrobe, myWardrobe, occ, cap, target) : '';
    const [edit, setEdit] = useState(false);
    return <article draggable onDragStart={e=>e.dataTransfer.setData('text/plain', String(i))} onDragOver={e=>e.preventDefault()} onDrop={e=>{ e.preventDefault(); const from=Number(e.dataTransfer.getData('text/plain')); if(from!==i) reorder(from,i); }} style={{...raised(dark), padding:10, marginTop:8}}>
        <div style={{display:'flex', alignItems:'center', gap:8}}>
            <span style={{fontSize:22}}>{icon}</span>
            <button type="button" onClick={()=>setEdit(!edit)} style={{flex:1, textAlign:'left', background:'none', border:0, color:'inherit'}}>
                <strong>{name}</strong>
                <div style={{fontSize:12, color:sub}}>{looks} / {target}{targetSet?'':' default'} outfits · cap {cap}{capSet?'':' default'}</div>
            </button>
            <button type="button" aria-label="Move up" disabled={i===0} onClick={()=>reorder(i,i-1)}>↑</button>
            <button type="button" aria-label="Move down" disabled={i===count-1} onClick={()=>reorder(i,i+1)}>↓</button>
            <label style={{fontSize:12}}><input type="checkbox" checked={!!active} onChange={e=>write(r,{Active:e.target.checked})} /> Active</label>
        </div>
        {hint && <p style={{fontSize:12, color:sub, margin:'6px 0 0'}}>{hint}</p>}
        {edit && <ScenarioFields {...{table,user,r,write,target,cap,targetSet,capSet,sub}} onArchive={onArchive} />}
    </article>;
}

function ScenarioFields({table, user, r, write, target, cap, targetSet, capSet, sub, onArchive}) {
    const occChoices = (fieldIn(table,'Occasion')?.options?.choices || []).map(c=>c.name);
    const weather = String(scenarioField(table, r, ['Weather band'], 'Both') || 'Both');
    const rename = (v) => {
        const patch: any = {Scenario: v};
        if (fieldIn(table, 'Scoped key')) patch['Scoped key'] = scopedKey(user.key, v);
        write(r, patch);
    };
    return <div style={{marginTop:8}}>
        <TextSave label="Name" value={r.name} onSave={rename} />
        <div style={{display:'flex', flexWrap:'wrap', gap:6, marginBottom:8}}>{ICONS.map(ic => <button key={ic} type="button" onClick={()=>write(r,{Icon:ic})} style={{minWidth:36, minHeight:36}}>{ic}</button>)}</div>
        <label style={{display:'block', fontSize:13, marginBottom:8}}>Brief
            <textarea defaultValue={String(scenarioField(table,r,['Brief','Goals','Constraints'],'') || '')} onBlur={e=>write(r,{Brief:e.target.value})} rows={3} style={{display:'block', width:'100%', marginTop:4}} />
        </label>
        <label style={{fontSize:13,color:sub}}>Occasion mapping
            <select value={str(r, fieldIn(table,'Occasion'))} onChange={e=>write(r,{Occasion:{name:e.target.value}})} style={{display:'block', width:'100%', minHeight:44}}>
                {occChoices.map(c => <option key={c}>{c}</option>)}
            </select>
        </label>
        <label style={{fontSize:13,color:sub}}>Weather band
            <select value={weather === 'Cool' ? 'Cold' : weather} onChange={e=>write(r,{'Weather band':{name:e.target.value}})} style={{display:'block', width:'100%', minHeight:44}}>
                {['Cold','Hot','Both'].map(c => <option key={c}>{c}</option>)}
            </select>
        </label>
        <Stepper label={'Target outfits'+(targetSet?'':' · default')} value={target} onChange={n=>write(r,{'Target outfits':n})} />
        <Stepper label={'Repeat cap'+(capSet?'':' · default')} value={cap} onChange={n=>write(r,{'Repeat cap':n})} />
        <button type="button" onClick={onArchive} style={{minHeight:44}}>Archive</button>
    </div>;
}

function AddScenario({tables, user, terms, dark, setErr, onDone, nextSort}) {
    const [name, setName] = useState(''), [icon, setIcon] = useState('🏠'), [brief, setBrief] = useState('');
    return <div style={{marginTop:8}}>
        <label style={{display:'block', fontSize:13}}>Name<input value={name} onChange={e=>setName(e.target.value)} style={{display:'block', width:'100%', minHeight:44, marginTop:4}} /></label>
        <div style={{display:'flex', flexWrap:'wrap', gap:6, margin:'8px 0'}}>{ICONS.map(ic => <button key={ic} type="button" onClick={()=>setIcon(ic)} style={{minWidth:36, minHeight:36, outline: icon===ic?'2px solid #1971CE':'none'}}>{ic}</button>)}</div>
        <label style={{display:'block', fontSize:13}}>Brief<textarea value={brief} onChange={e=>setBrief(e.target.value)} rows={3} style={{width:'100%'}} /></label>
        <p style={{fontSize:12}}>Target 15 · default · Repeat cap 3 · default · Occasion defaults to a new Term of the same name.</p>
        <button type="button" onClick={async()=>{
            const n = name.trim(); if (!n) return;
            if (tables.terms) {
                const existing = terms.find(t => str(t, fieldIn(tables.terms,'Term'))===n && str(t, fieldIn(tables.terms,'Facet'))==='Occasion' && mine(tables.terms, t, user.id));
                if (!existing) await safeCreate(tables.terms, {Term:n, Facet:{name:'Occasion'}, Icon:icon, Users:[{id:user.id}], 'Scoped key': JSON.stringify([[user.key],'Occasion',n])}, setErr);
            }
            const fields: any = {Scenario:n, Icon:icon, Brief:brief, Occasion:{name:n}, 'Weather band':{name:'Both'}, 'Target outfits':15, 'Repeat cap':3, Active:true, 'Sort order':nextSort, Archived:false, Kind:{name:'Standing'}, Users:[{id:user.id}], 'Scoped key': scopedKey(user.key, n)};
            if (fieldIn(tables.scenarios, 'Scenario status')) fields['Scenario status'] = {name:'Active'};
            await safeCreate(tables.scenarios, fields, setErr);
            onDone();
        }} style={{...raised(dark), width:'100%', minHeight:44, marginTop:8}}>Create scenario</button>
        <button type="button" onClick={onDone}>Cancel</button>
    </div>;
}

initializeBlock({interface: () => <App />});
