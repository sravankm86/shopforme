import React, {useContext, useEffect, useMemo, useRef, useState} from 'react';
import {initializeBlock, useBase, useRecords, useColorScheme} from '@airtable/blocks/interface/ui';
import {FieldType} from '@airtable/blocks/interface/models';
import {CompactFilters,filtered,option,categoryGlyph,canonicalCategory,GARMENT_CATEGORIES,matchesSearch,Glyph} from './filters';
import {Insights} from './insights';

// Short JSX factory for the compiled Airtable deployment payload (build.sh).
const h = React.createElement, Fragment = React.Fragment;
const CLASS_0 = 'flex items-center justify-between';
const CLASS_1 = 'mx-auto flex flex-col';
const CLASS_2 = 'flex items-center justify-center';
const CLASS_3 = 'flex flex-1 items-center justify-center';
const CLASS_4 = 'flex items-center';
const CLASS_5 = 'mt-16 flex flex-col items-center text-center';
const CLASS_6 = 'flex min-w-0 flex-col';
const CLASS_7 = 'pointer-events-none absolute flex justify-center';
const CLASS_8 = 'flex min-w-0 items-center';
const CLASS_9 = 'flex items-center justify-center text-center';
const CLASS_10 = 'flex min-h-0 w-full flex-1 items-center justify-center';
const CLASS_11 = 'flex w-full items-center text-left';
const CLASS_12 = 'mx-auto flex items-center justify-between px-4';
const CLASS_13 = 'mx-auto flex flex-col px-4';
const CLASS_14 = 'flex items-baseline justify-between';
const CLASS_15 = 'grid grid-cols-2';
const CLASS_16 = 'relative min-w-0';
const COLOR_0 = '#F5F5F7';
const COLOR_1 = '#1D1D1F';
const COLOR_2 = '#EEEDEA';
const COLOR_3 = '#111113';
const COLOR_4 = '#FAFAF8';
const COLOR_5 = '#A1A1A6';
const COLOR_6 = '#6E6E73';
const COLOR_7 = '#2C2C2E';
const COLOR_8 = '#48484A';
const COLOR_9 = '#FFFFFF';
const COLOR_10 = 'rgba(17,17,19,0.86)';
const COLOR_11 = 'rgba(250,250,248,0.86)';
const COLOR_12 = '#0A84FF';
const COLOR_13 = '#FF453A';
const COLOR_14 = '#D70015';
const COLOR_15 = '#0066CC';
const COLOR_16 = 'rgba(255,255,255,0.92)';
const COLOR_17 = '0 1px 4px rgba(0,0,0,0.12)';
const COLOR_18 = '#1C1C1E';
const COLOR_19 = '#3A3A3C';
const COLOR_20 = '#E5E5EA';
const COLOR_21 = 'rgba(255,255,255,0.22)';
const COLOR_22 = '#16A34A';
const COLOR_23 = '#DC2626';
const COLOR_24 = '#404044';
const COLOR_25 = '#DAD8D3';

const SLOT: Record<string, number> = {outerwear:0,sweaters:1,shirts:2,'one-pieces':2,sets:2,pants:3,shorts:3,shoes:4,accessories:5};

const SCENARIO_ICON: Record<string, string> = {
    Home: '🏠',
    Office: '💼',
    'Casual outing': '⚽',
    'Formal outing': '🎩',
    Event: '🎉',
    Workout: '🏋️',
    'Outdoor activity': '🥾',
    // Common scenarios in other people's bases
    Travel: '✈️',
    Flight: '✈️',
    'Family visit': '👪',
    'Family event': '🎊',
    'House party': '🎈',
    'Play date': '🧸',
    'Play at park': '🛝',
    Outing: '🚶',
    School: '🎒',
};


type Piece = {
    id: string;
    name: string;
    photo: string | null;
    w: number;
    h: number;
    slot: number;
    box: number[] | null;
    blend: boolean;
    accent: string | null;
    cut: string | null;
    short: string | null;
    mode: string;
    isShorts: boolean;
    garmentCategory?: string;
    source?: 'Wardrobe' | 'Watchlist';
    ordered?: boolean;
};

const SURFACE = '#F3F0EB';
const UI_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, "Segoe UI", Roboto, sans-serif';
const TITLE_FONT = 'ui-serif, "New York", "Iowan Old Style", "Charter", Georgia, serif';

const ICONS: Record<string, React.ReactNode> = {
    down: (
        <>
            <path d="M17 14V2" />
            <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
        </>
    ),
    lock: (
        <>
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </>
    ),
    unlock: (
        <>
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 7.75-1.4" />
        </>
    ),
    note: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
    sparkles: <><path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0l1.58 6.13a2 2 0 0 0 1.44 1.44l6.13 1.58a.5.5 0 0 1 0 .96l-6.13 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0Z" /><path d="M20 3v4M22 5h-4M4 17v2M5 18H3" /></>,
    bot: <><rect x="4" y="7" width="16" height="13" rx="4" /><path d="M12 3v4M9 12v1m6-1v1M9 17h6" /><circle cx="12" cy="3" r="1" /></>,
    person: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2" /></>,
    chevron: <path d="m6 9 6 6 6-6" />,
    filter: <><path d="M4 7h16M7 12h10m-7 5h4" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></>,
    edit: (
        <>
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </>
    ),
};

function Icon({name, size = 20, filled = false}: {name: string; size?: number; filled?: boolean}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? 'currentColor' : 'none'}
            fillOpacity={filled ? 0.18 : 0}
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {ICONS[name]}
        </svg>
    );
}
const WEATHERS = [
    {key: 'Cold', icon: '❄️', label: 'Cold'},
    {key: 'Hot', icon: '☀️', label: 'Hot'},
];
// Occasions come from the base, not the code: Terms records with Facet
// Occasion. Active terms (Retired unticked) are the chips, in Order; a retired
// term with Maps to shows its looks under that term. With no Terms table or no
// occasion terms, the chips fall back to the Occasion field's choices that have
// looks or a known icon. termIcons holds each term's own Icon (set by App).
type OccasionTerms = {active: string[]; aliases: Record<string, string>; icons: Record<string, string>};
let termIcons: Record<string, string> = {};
const occIcon = (n: string) => termIcons[n] || SCENARIO_ICON[n] || '';


// Shorts: a Shorts category, or a bottoms piece whose name says short(s) (not "short sleeve").
function isShortsPiece(cat: string, name: string, short: string) {
    if (cat === 'shorts') return true;
    const t = `${name} ${short}`;
    return /\bshorts?\b/i.test(t) && !/short[- ]sleeve/i.test(t) && !/\b(tee|t-shirt|shirt|polo|top)s?\b/i.test(t);
}

function parseCrop(s: string) {
    if (!s) return {box: null, blend: false, accent: null};
    const [b, bl, ac] = s.split(';');
    const nums = (b || '').split(',').map(Number);
    const box = nums.length === 4 && nums.every(n => !isNaN(n)) && nums[2] > nums[0] && nums[3] > nums[1] ? nums : null;
    return {box, blend: bl === '1', accent: ac && /^#[0-9a-fA-F]{6}$/.test(ac) ? ac : null};
}

function mix(hex: string, base: string, t: number) {
    const p = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const a = p(hex);
    const b = p(base);
    const c = a.map((x, i) => Math.round(b[i] + (x - b[i]) * t));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Shared header controls. Accent ring is a shadow, never an outline border.
function raised(dark: boolean, on = false): React.CSSProperties {
    return {border: 0, borderRadius: 12, cursor: 'pointer',
        background: dark ? '#37373B' : '#FFF', color: dark ? COLOR_0 : COLOR_1,
        boxShadow: on ? (dark ? '0 0 0 2px #78B8FF,0 5px 9px #0009' : '0 0 0 2px #1971CE,0 5px 10px #0002') :
            (dark ? '0 2px 5px #0008' : '0 2px 6px #0002'),
        transform: on ? 'translateY(-1px)' : undefined};
}
// Binary filter helpers: the same compatible all-season base can count once in each mode.
function normalizeWeather(v: string | null) {
    return v === 'Hot' ? 'Hot' : 'Cold';
}
function fitsWeather(x: any, band: string) {
    const modes = x.pieces.map((p:any)=>p.mode);
    return band === 'Hot' ? !modes.includes('Cold') : band === 'Cold' && !modes.includes('Hot');
}
function weatherLayers(x:any,band:string) {
    return {warm:band==='Cold' && x.warmPieces.length>0,insul:band==='Cold' && x.insulPieces.length>0};
}
function filterCounts(rows:any[],band:string,occasion:string,lock:string) {
    const weather=rows.filter(x=>fitsWeather(x,band));
    const filtered=weather.filter(x=>!occasion||x.sc.includes(occasion));
    const locked=filtered.filter(x=>x.isLocked);
    const unlocked=filtered.filter(x=>!x.isLocked);
    return {weather,filtered,shown:lock==='Locked'?locked:lock==='Unlocked'?unlocked:filtered,counts:{All:filtered.length,Locked:locked.length,Unlocked:unlocked.length}};
}

// Shared live-look and usage logic for both tabs.
function isActiveLook(r: any, {retired, reject, picks}: any) {
    return !(retired && r.getCellValue(retired)) && !(reject && r.getCellValue(reject)) && !(picks && ((r.getCellValue(picks) as any[]) || []).length);
}
function noteHash(note: string) {
    if (!note) return '';
    let h = 14695981039346656037n;
    for (const b of new TextEncoder().encode(note)) h = ((h ^ BigInt(b)) * 1099511628211n) & 0xffffffffffffffffn;
    return h.toString(16).padStart(16, '0');
}
function outfitComponents(groups: {id: string}[][]) {
    return groups.map(group => Array.from(new Set(group.map(p => p.id))).sort());
}
function signatureParts(note: string, groups: {id: string}[][]) {
    const parts = outfitComponents(groups);
    return {core: parts.slice(0, 3), picks: parts.length > 3 ? parts[3] : [], hash: noteHash(note)};
}
function outfitSignature(note: string, ...groups: {id: string}[][]) {
    const {core, picks, hash} = signatureParts(note, groups);
    // v3 only when Shopping picks are present, so existing v2 looks stay valid.
    return picks.length ? 'v3:' + JSON.stringify([...core, picks, hash]) : 'v2:' + JSON.stringify([...core, hash]);
}
function signatureMatches(stored: string, note: string, ...groups: {id: string}[][]) {
    const {core, picks, hash} = signatureParts(note, groups);
    if (picks.length) return stored === 'v3:' + JSON.stringify([...core, picks, hash]);
    return stored === 'v2:' + JSON.stringify([...core, hash]) || (!note && stored === 'v1:' + JSON.stringify(core));
}
function tryOnUrls(stored: string, note: string, attachments: any[], hasWarm: boolean, ...groups: {id: string}[][]) {
    const att = attachments || [];
    const urls = att.map((a: any) => a?.thumbnails?.large?.url || a?.url || '');
    const maxImages = hasWarm ? 2 : 1;
    return signatureMatches(stored, note, ...groups) && att.length >= 1 && att.length <= maxImages && urls.every(Boolean) ? urls : [];
}
function liveLookRows(props: any, outfitRecords: any[], wardrobeRecords: any[], aliases: Record<string, string>) {
    const {items, scenarios, reason, rejectionReasons, photos, category, locked, purpose, warm, insul, wmode, crop, cutout, short, num, updatedBy, wtype, wstatus, acquisition, personImage, personSignature} = props;
    const byId: Record<string, Piece> = {};
    for (const r of wardrobeRecords) {
        const att = r.getCellValue(photos) as any[] | null;
        const first = att && att.length ? att[0] : null;
        const th = first?.thumbnails?.large;
        const url = first ? th?.url || first.url : null;
        const cat = r.getCellValueAsString(category).trim().toLowerCase();
        const c = parseCrop(crop ? r.getCellValueAsString(crop) : '');
        byId[r.id] = {
            id: r.id,
            name: r.name,
            photo: url,
            w: th?.width || first?.width || 1000,
            h: th?.height || first?.height || 1000,
            garmentCategory: canonicalCategory(cat),
            slot: wtype && r.getCellValueAsString(wtype) === 'Dress Jacket' ? 1 : SLOT[cat] ?? 9,
            ...c,
            cut: cutout ? r.getCellValueAsString(cutout).trim() || null : null,
            short: short ? r.getCellValueAsString(short).trim() || null : null,
            mode: (wmode ? r.getCellValueAsString(wmode) : '') || 'All',
            isShorts: isShortsPiece(cat, r.name, short ? r.getCellValueAsString(short) : ''),
            type: wtype ? r.getCellValueAsString(wtype) : '',
            kept: !wstatus || !r.getCellValueAsString(wstatus) || r.getCellValueAsString(wstatus) === 'Kept',
            ordered: !!acquisition && r.getCellValueAsString(acquisition) === 'Ordered' && r.getCellValueAsString(wstatus) === 'Unconfirmed',
            source: 'Wardrobe',
        } as any;
    }
    const toPieces = (r: any, f: any): Piece[] =>
        f
            ? ((r.getCellValue(f) as any[]) || [])
                  .map((l:any) => byId[l.id]).filter(Boolean)
                  .sort((a, b) => a.slot - b.slot)
            : [];

    const rows = outfitRecords
        .filter(r => isActiveLook(r, props))
        .map(r => {
            const raw = purpose ? r.getCellValueAsString(purpose) : '';
            const pv = aliases[raw] || raw;
            const sc = purpose
                ? pv
                    ? [pv]
                    : []
                : scenarios
                  ? ((r.getCellValue(scenarios) as any[]) || []).map(s => s.name as string)
                  : [];
            const pieces = toPieces(r, items);
            const warmPieces = toPieces(r, warm), insulPieces = toPieces(r, insul);
            // Use the actual links, not the subset resolved to visible wardrobe cards.
            const ids = [items, warm, insul].map(f => f ? ((r.getCellValue(f) as any[]) || []) : []);
            const note = reason ? (r.getCellValue(reason) as string) || '' : '';
            const att = personImage ? (r.getCellValue(personImage) as any[]) || [] : [];
            const aiImages = personSignature ? tryOnUrls(r.getCellValueAsString(personSignature), note, att, !!ids[1].length, ...ids) : [];
            const modes = pieces.map(p => p.mode);
            const lookMode = modes.includes('Cold') ? 'Cold' : modes.includes('Hot') ? 'Hot' : 'All';
            return {
                record: r,
                name: r.name,
                num: num ? Number(r.getCellValue(num)) || 0 : 0,
                sc,
                lookMode,
                shorts: pieces.some(p => p.isShorts),
                pieces,
                warmPieces,
                insulPieces,
                aiImages,
                isLocked: locked ? !!r.getCellValue(locked) : false,
                occ: pv,
                note,
                rejectionReasons:readRejections(r,rejectionReasons),
                updatedBy: updatedBy ? r.getCellValueAsString(updatedBy).trim() : '',
            };
        });

    return {rows, byId};
}
function usageOf(rows: any[]) {
    const result: Record<string, any[]> = {};
    for (const look of rows) {
        const ids = new Set<string>([...look.pieces, ...look.warmPieces, ...look.insulPieces].map(p => p.id));
        for (const id of ids) (result[id] ||= []).push(look);
    }
    return result;
}
function Deck(props: any) {
    const family=useContext(FamilyContext);
    const {outfits, wardrobe, items, scenarios, reject, reason, photos, category, locked, purpose, warm, insul, wmode, retired, crop, cutout, short, num, picks, updatedBy, wtype, wstatus, occTerms, scenarioRecords} =
        props;
    const terms: OccasionTerms | null = occTerms && occTerms.active.length ? occTerms : null;
    const aliases: Record<string, string> = terms ? terms.aliases : {};
    const {colorScheme} = useColorScheme();
    const dark = colorScheme === 'dark';
    const outfitRecords = useScopedRecords(outfits);
    const wardrobeRecords = useScopedRecords(wardrobe);
    const shoppingRecords=useScopedRecords(props.shop);
    const [explore,setExplore]=useState(''),[exploreOcc,setExploreOcc]=useState(''),[repeatId,setRepeatId]=useState(''),[repeatCategory,setRepeatCategory]=useState('');
    const [targetDraft,setTargetDraft]=useState<string|null>(null),[targetBusy,setTargetBusy]=useState(false),[targetError,setTargetError]=useState('');
    useEffect(()=>{if(props.active===false){setExplore('');setExploreOcc('');setRepeatId('');setRepeatCategory('');setTargetDraft(null);setTargetError('');}},[props.active]);
    // Tapping the selected chip again clears it; no chip selected means no filter.
    // Both choices are remembered on the device.
    const [scenario, setScenarioRaw] = useState<string>(() => {
        try {
            return window.localStorage.getItem('outfits.scen2.'+family.user.id) || '';
        } catch {
            return '';
        }
    });
    const [temp, setTempRaw] = useState<string>(() => {
        try {return normalizeWeather(window.localStorage.getItem('outfits.weather2.'+family.user.id));} catch {return 'Cold';}
    });
    const setTemp = (k: string) => {
        const v=normalizeWeather(k);setTempRaw(v);
        try {window.localStorage.setItem('outfits.weather2.'+family.user.id,v);}catch{}
    };
    const [editing, setEditing] = useState<any>(null);
    const [lockFilter, setLockFilter] = useState('All');
    const [query,setQuery]=useState('');
    const [undo, setUndo] = useState<{record: any; name: string; prev: string} | null>(null);

    const {rows, byId} = liveLookRows(props, outfitRecords, wardrobeRecords, aliases);
    const choiceNames = (f: any) => ((f?.options?.choices as any[]) || []).map(c => c.name as string);
    rows.sort((a, b) => (a.num && b.num ? a.num - b.num : a.name.localeCompare(b.name, undefined, {numeric: true})));
    const used = new Set<string>();
    rows.forEach(x => x.sc.forEach((n: string) => used.add(n)));
    const scenarioOptions = terms
        ? terms.active
        : purpose
          ? choiceNames(purpose).filter(n => used.has(n) || (scenarioRecords||[]).some((s:any)=>s.occ===n))
          : Array.from(used).sort();
    // Occasion order, then Hot before All before Cold, then No. Each look keeps its own No.
    const MODE_ORDER: Record<string, number> = {Hot: 0, All: 1, Cold: 2};
    const occIndex = (x: any) => {
        const i = scenarioOptions.indexOf(x.sc[0]);
        return i < 0 ? 99 : i;
    };
    rows.sort((a, b) => occIndex(a) - occIndex(b) || MODE_ORDER[a.lookMode] - MODE_ORDER[b.lookMode] || a.num - b.num);
    const occasion = scenarioOptions.includes(scenario) ? scenario : '';
    const band = normalizeWeather(temp);
    const groups=[
      {key:'weather',label:'Weather',required:true,options:[option('Hot','sun'),option('Cold','snow')],match:(x:any,k:string)=>fitsWeather(x,k)},
      {key:'occasion',label:'Occasion',options:scenarioOptions.map(n=>option(n,occIcon(n)||'help')),match:(x:any,k:string)=>x.sc.includes(k)},
      {key:'lock',label:'Lock status',options:[option('Locked','lock'),option('Unlocked','unlock')],match:(x:any,k:string)=>x.isLocked===(k==='Locked')}
    ];
    const defaults={weather:['Cold']},values={weather:[band],occasion:occasion?[occasion]:[],lock:lockFilter==='All'?[]:[lockFilter]};
    const searched=rows.filter(x=>matchesSearch([x.name,'#'+x.num,x.num,x.note,x.sc.join(' '),...x.pieces.map(p=>p.short||p.name),...x.warmPieces.map(p=>p.short||p.name),...x.insulPieces.map(p=>p.short||p.name)].join(' '),query));
    const shown=filtered(searched,groups,values);
    const apply=(v:any)=>{setTemp(v.weather?.[0]||'Cold');const o=v.occasion?.[0]||'';setScenarioRaw(o);try{localStorage.setItem('outfits.scen2.'+family.user.id,o);}catch{}setLockFilter(v.lock?.[0]||'All');};
    const layersFor=(x:any)=>weatherLayers(x,band);

    const canEdit = !!reject && outfits.hasPermissionToUpdateRecords();
    const canReject=canEdit&&!!props.rejectionReasons&&!!reason;

    const doReject = async (o: any, why: string, labels:string[]) => {
        const fields: any = {[reject.id]: true,[props.rejectionReasons.id]:rejectionCells(labels)};
        if (reason && why !== o.note) fields[reason.id] = why;
        await scopedUpdate(family, outfits, o.record, fields);
        setUndo({record: o.record, name: o.num ? `#${o.num}` : o.name, prev: o.note});
        await auditRejection(family,outfits,o.record,'Reject look',labels,why);
    };
    const saveNote = async (o: any, text: string) => {
        if (!reason) return;
        await scopedUpdate(family, outfits, o.record, {[reason.id]: text});
    };
    const doUndo = async () => {
        if (!undo) return;
        const fields: any = {[reject.id]: false,[props.rejectionReasons.id]:[]};
        if (reason) fields[reason.id] = undo.prev || '';
        await scopedUpdate(family, outfits, undo.record, fields);
        await auditRejection(family,outfits,undo.record,'Undo rejection',[],undo.prev);
        setUndo(null);
    };
    const toggleLock = async (o: any) => {
        await scopedUpdate(family, outfits, o.record, {[locked.id]: !o.isLocked});
    };
    // Manual edits are attributed for audit; only Locked freezes an outfit.
    const canOverride = !!updatedBy && outfits.hasPermissionToUpdateRecords();
    const saveEdit = async (o: any, sel: any) => {
        if (o.isLocked) return;
        const fields: any = {};
        if (items) fields[items.id] = sel.items.map((id: string) => ({id}));
        if (warm) fields[warm.id] = sel.warm.map((id: string) => ({id}));
        if (insul) fields[insul.id] = sel.insul.map((id: string) => ({id}));
        if (purpose && sel.occ) fields[purpose.id] = {name: sel.occ};
        if (updatedBy) fields[updatedBy.id] = 'Manual';
        await scopedUpdate(family, outfits, o.record, fields);
    };
    const canCreate = !!(items && purpose && updatedBy && scenarios && locked && reject && retired && outfits.hasPermissionToCreateRecords());
    const createManual = async (sel: any) => {
        const ids = [...sel.items, ...sel.warm, ...sel.insul];
        if (!sel.items.length || !sel.occ || !sel.scenarioId || ids.some((id: string) => !(byId[id] as any)?.kept) || new Set(ids).size !== ids.length) throw new Error('Choose owned, distinct pieces, an occasion and a scenario.');
        const sc = (scenarioRecords || []).find((r: any) => r.id === sel.scenarioId && r.occ === sel.occ);
        if (!sc) throw new Error('Choose an active scenario.');
        const fields: any = {[outfits.primaryField.id]: sel.name.trim() || sel.occ + ' – ' + sel.items.map((id: string) => byId[id].short || byId[id].name).join(' · '), [items.id]: sel.items.map((id: string) => ({id})), [purpose.id]: {name: sel.occ}, [scenarios.id]: [{id: sc.id}], [updatedBy.id]: 'Manual', [locked.id]: false, [reject.id]: false, [retired.id]: false};
        if (warm) fields[warm.id] = sel.warm.map((id: string) => ({id}));
        if (insul) fields[insul.id] = sel.insul.map((id: string) => ({id}));
        if (!outfits.hasPermissionToCreateRecords([{fields}])) throw new Error('No permission to create this outfit.');
        await scopedCreate(family, outfits, fields);
        setScenarioRaw('');
        const baseModes=sel.items.map((id:string)=>byId[id]?.mode);
        setTemp(baseModes.includes('Hot')?'Hot':baseModes.includes('Cold')?'Cold':band);
        setLockFilter('All');setQuery('');
    };
    useEffect(() => {
        if (!undo) return;
        const t = setTimeout(() => setUndo(null), 6000);
        return () => clearTimeout(t);
    }, [undo]);

    const pageBg = dark ? COLOR_3 : COLOR_4;
    const ink = dark ? COLOR_0 : COLOR_1;
    const sub = dark ? COLOR_5 : COLOR_6;
    const track = dark ? COLOR_7 : COLOR_2;
    const pill = dark ? COLOR_8 : COLOR_9;


    const goExplore=(view:string)=>{setTargetDraft(null);setTargetError('');setExplore(view);try{window.scrollTo(0,0)}catch{}};
    const targetField=fieldIn(props.scenarioTable,'Outfit target');
    const targetFor=(occ:string)=>{
        const matching=(scenarioRecords||[]).filter((r:any)=>r.occ===occ&&r.standing&&owns(props.scenarioTable,r.record,family.user.id));
        return matching.length===1?matching[0]:null;
    };
    const targetRow=targetFor(exploreOcc);
    const goal=(r:any)=>Number.isSafeInteger(r?.target)&&r.target>0?r.target:null;
    const target=goal(targetRow);
    const lockedCount=(occ:string)=>rows.filter(o=>o.isLocked&&o.sc.includes(occ)).length;
    const progress=(count:number,n:number|null)=>n?<div style={{height:4,background:track,borderRadius:4,overflow:'hidden'}}><div style={{height:'100%',background:ink,width:Math.min(100,count/n*100)+'%'}}/></div>:null;
    const saveTarget=async()=>{
        const v=targetDraft?.trim(),n=v?Number(v):null;
        if(n!==null&&(!Number.isSafeInteger(n)||n<1)){setTargetError('Enter a positive whole number.');return}
        if(!targetRow||!targetField)return;
        setTargetBusy(true);setTargetError('');
        try{await scopedUpdate(family,props.scenarioTable,targetRow.record,{[targetField.id]:n});setTargetDraft(null)}
        catch(e:any){setTargetError(e?.message||'Unable to save target.')}
        finally{setTargetBusy(false)}
    };
    const exploreLooks=rows.filter(o=>!exploreOcc||o.sc.includes(exploreOcc));
    const unlockedLooks=exploreLooks.filter(o=>!o.isLocked);
    const repeated=Object.entries(usageOf(exploreLooks)).filter(([,ls])=>ls.length>2).sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]));
    const repeatGroups=[...GARMENT_CATEGORIES,'Needs category'].map(n=>({name:n,pieces:repeated.filter(([id])=>(byId[id]?.garmentCategory||'Needs category')===n)})).filter(g=>g.pieces.length);
    const repeatSelection=repeatGroups.some(g=>g.name===repeatCategory)?repeatCategory:'';
    const sp=props.shop;
    const sf=(n:string)=>fieldIn(sp,n);
    const shopItems=shoppingRecords.filter(r=>{
        const status=str(r,sf('Status')),decision=str(r,sf('Decision'));
        if(!watchlistActive(status,decision)||decision==='Passed'||status==='Promoting')return false;
        if(!exploreOcc)return true;
        const field=sf('Scenario preference'),stored=field?((r.getCellValue(field)||[]) as any[]).map(x=>aliases[x.name]||x.name):[];
        if(stored.length)return stored.includes(exploreOcc);
        return outfitRecords.some(o=>!(reject&&o.getCellValue(reject))&&!(retired&&o.getCellValue(retired))&&idsOf(o,picks).includes(r.id)&&(aliases[str(o,purpose)]||str(o,purpose))===exploreOcc);
    });
    const exploreIds=shopItems.map(r=>r.id);
    const firstPick=shopItems[0],pickPhoto=firstPick&&sf('Images')?attachmentUrls(firstPick.getCellValue(sf('Images')))[0]:null;
    const preview=(url:string|undefined|null)=>url?<img src={url} alt="" style={{width:70,height:82,objectFit:'contain',borderRadius:12,background:SURFACE}}/>:null;
    const exploreTile=(label:string,detail:string,onClick:()=>void,url?:string|null)=><button type="button" onClick={onClick} style={{display:'flex',alignItems:'center',gap:12,width:'100%',textAlign:'left',minHeight:74,borderRadius:18,background:pill,padding:12,color:ink}}>{preview(url)}<span style={{flex:1}}><strong style={{fontSize:17}}>{label}</strong><span style={{display:'block',fontSize:13,color:sub,marginTop:4}}>{detail}</span></span><span aria-hidden="true">›</span></button>;
    const card=(o:any,exploring=false)=><OutfitCard
                        key={o.record.id}
                        o={o}
                        dark={dark}
                        ink={ink}
                        sub={sub}
                        canEdit={canEdit}
                        hasLock={!!locked}
                        hasNote={!!reason}
                        onReject={canReject?(why:string,labels:string[])=>doReject(o,why,labels):undefined}
                        onSaveNote={(t: string) => saveNote(o, t)}
                        onLock={() => toggleLock(o)}
                        onEdit={() => setEditing(o)}
                        canOverride={canOverride}
                        layers={exploring?weatherLayers(o,fitsWeather(o,'Cold')?'Cold':'Hot'):layersFor(o)}
                        surfaceBg={pageBg}
                    />;

    const drill=explore==='unlocked'?unlockedLooks:explore==='piece'?exploreLooks.filter(o=>[...o.pieces,...o.warmPieces,...o.insulPieces].some(p=>p.id===repeatId)):[];
    const backExplore=()=>goExplore(explore==='home'?'':explore==='scenario'?'home':'scenario');
    const exploreTitle=explore==='home'?'Explore':explore==='scenario'?exploreOcc:explore==='unlocked'?'Reimagine your outfits':explore==='watch'?'Expand your wardrobe':byId[repeatId]?.short||byId[repeatId]?.name||'Outfits';
    const tileGrid={display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:12};
    const tileStyle={background:pill,color:ink,borderRadius:16,padding:14,textAlign:'left' as const};
    return (
        <div style={{minHeight: '100vh', background: pageBg, color: ink, fontFamily: UI_FONT, fontSize: 15, WebkitFontSmoothing: 'antialiased'}} className="pb-12">
            {explore?<div className="mx-auto px-4 pt-2" style={{maxWidth:440}}>
                <button type="button" onClick={backExplore} disabled={targetBusy} style={{color:ink,minHeight:44}}>‹ {explore==='home'?'Outfits':explore==='scenario'?'Explore':exploreOcc}</button>
                <h2 style={{fontSize:24,fontWeight:700,marginBottom:12}}>{exploreTitle}</h2>
                {explore==='home'?<div style={tileGrid}>{scenarioOptions.map(n=>{
                    const count=lockedCount(n),t=goal(targetFor(n));
                    return <button type="button" key={n} onClick={()=>{setExploreOcc(n);setRepeatCategory('');goExplore('scenario')}} style={{...tileStyle,aspectRatio:'1/1',display:'flex',flexDirection:'column',justifyContent:'space-between'}}>
                        <Glyph name={occIcon(n)||'help'} size={24}/><strong style={{fontSize:17}}>{n}</strong>
                        <div><strong style={{fontSize:24}}>{count}{t?' / '+t:''}</strong><div style={{color:sub,fontSize:13}}>{t?'Locked outfits':'Locked · No target'}</div>{progress(count,t)}</div>
                    </button>
                })}</div>:explore==='scenario'?<div style={{display:'flex',flexDirection:'column',gap:14}}>
                    <div style={{...tileStyle,background:track}}>
                        <div className="flex items-center justify-between"><div><strong style={{fontSize:25}}>{lockedCount(exploreOcc)}{target?' / '+target:''}</strong><div style={{color:sub,fontSize:13}}>Locked outfits</div></div>
                        {targetRow&&targetField?<button type="button" onClick={()=>{setTargetDraft(target?String(target):'');setTargetError('')}} className="px-3 py-2" style={{color:ink}}>{target?'Edit target':'Set target'}</button>:<span style={{color:sub}}>No target set</span>}</div>
                        {progress(lockedCount(exploreOcc),target)}
                        {targetDraft!==null&&<div className="mt-3 flex flex-col gap-2"><input aria-label="Outfit target" type="number" min={1} step={1} placeholder="No target" value={targetDraft} disabled={targetBusy} onChange={e=>setTargetDraft(e.target.value)} style={{color:ink,background:pageBg,borderRadius:8,padding:10}}/><div className="flex gap-3"><button type="button" disabled={targetBusy} onClick={saveTarget}>Save</button><button type="button" disabled={targetBusy} onClick={()=>{setTargetDraft(null);setTargetError('')}}>Cancel</button></div>{targetError&&<p role="alert">{targetError}</p>}</div>}
                    </div>
                    {exploreTile('Reimagine your outfits',unlockedLooks.length+' unlocked outfits',()=>goExplore('unlocked'),unlockedLooks[0]?.aiImages[0]||unlockedLooks[0]?.pieces[0]?.photo)}
                    {exploreTile('Expand your wardrobe',shopItems.length+' watchlist '+(shopItems.length===1?'item':'items'),()=>goExplore('watch'),pickPhoto)}
                    <h3 style={{fontSize:19,fontWeight:700,marginTop:6}}>Repeated pieces</h3>
                    {repeatGroups.length>0&&<div className="flex flex-wrap gap-2">{[{name:'',pieces:repeated},...repeatGroups].map(g=><button key={g.name} type="button" aria-pressed={repeatSelection===g.name} onClick={()=>setRepeatCategory(g.name)} style={{borderRadius:18,padding:'8px 12px',background:repeatSelection===g.name?ink:track,color:repeatSelection===g.name?pageBg:ink}}>{g.name||'All'} · {g.pieces.length}</button>)}</div>}
                    {repeatGroups.filter(g=>!repeatSelection||g.name===repeatSelection).map(g=><React.Fragment key={g.name}><strong>{g.name}</strong><div style={tileGrid}>{g.pieces.map(([id,ls])=><button type="button" key={id} onClick={()=>{setRepeatId(id);goExplore('piece')}} style={tileStyle}>
                        {byId[id]?.photo?<img src={byId[id].photo!} alt="" style={{width:'100%',aspectRatio:'1/1',objectFit:'contain',borderRadius:10,background:SURFACE}}/>:<div style={{aspectRatio:'1/1',background:track,borderRadius:10}}/>}
                        <strong style={{display:'block',marginTop:8}}>{byId[id]?.short||byId[id]?.name||'Piece'}</strong><span style={{color:sub}}>{ls.length} outfits</span>
                    </button>)}</div></React.Fragment>)}{!repeated.length&&<p style={{color:sub}}>No pieces in 3 or more outfits.</p>}
                </div>:explore==='watch'?<Shop shop={sp} outfits={outfits} wardrobe={wardrobe} terms={props.terms} activeTab={props.active} exploreIds={exploreIds}/>:<div style={{display:'flex',flexDirection:'column',gap:24}}><p style={{color:sub}}>{drill.length} {drill.length===1?'outfit':'outfits'}</p>{drill.map(o=>card(o,true))}{!drill.length&&<p style={{color:sub}}>No outfits to review.</p>}</div>}
            </div>:<>
            <div className="mx-auto px-4" style={{maxWidth:440,position:'sticky',top:0,zIndex:20,background:pageBg}}>
                <CompactFilters {...{dark,groups,values,defaults,query,setQuery}} rows={searched} onChange={apply} unit="looks" active={props.active!==false} explore={()=>{setExploreOcc('');goExplore('home')}} add={canCreate?()=>setEditing({isCreate:true,pieces:[],warmPieces:[],insulPieces:[],occ:occasion}):undefined} addLabel="Add outfit"/>
            </div>

            <div className="mx-auto flex flex-col px-4 pt-2" style={{maxWidth: 440, gap: 24}}>
                {shown.map(o=>card(o))}
                {!shown.length && (
                    <div className={CLASS_5}>
                        <div className="text-4xl">✨</div>
                        <p className="mt-3" style={{fontFamily: TITLE_FONT, fontSize: 22, fontWeight: 600}}>
                            No looks here yet
                        </p>
                    </div>
                )}
            </div>
            </>}
            {undo && (
                <div
                    className="fixed left-1/2 flex items-center gap-3 rounded-full px-4"
                    style={{
                        bottom: TAB_H + 16,
                        transform: 'translateX(-50%)',
                        height: 44,
                        background: dark ? COLOR_0 : COLOR_1,
                        color: dark ? COLOR_1 : COLOR_9,
                        boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
                        zIndex: 50,
                    }}
                >
                    <span>Hid {undo.name}</span>
                    <button onClick={doUndo} style={{fontWeight: 600, color: dark ? COLOR_12 : '#64D2FF'}}>
                        Undo
                    </button>
                </div>
            )}
            {editing && (
                <EditSheet
                    look={editing}
                    pool={Object.values(byId)}
                    occs={terms ? terms.active : purpose ? choiceNames(purpose) : []}
                    hasWarm={!!warm}
                    hasInsul={!!insul}
                    scenarioRecords={scenarioRecords || []}
                    dark={dark}
                    onClose={() => setEditing(null)}
                    onSave={(sel: any) => editing.isCreate ? createManual(sel) : saveEdit(editing, sel)}
                />
            )}
        </div>
    );
}

function LookTitle({num, pieces, sc, ink, sub}: {num: number; pieces: Piece[]; sc: string[]; ink: string; sub: string}) {
    return (
        <div className="flex items-start" style={{padding: '8px 4px 0', gap: 8}}>
            {num > 0 && <span aria-label={`Outfit ${num}`} style={{flexShrink: 0, color: sub, fontSize: 12, fontWeight: 500, lineHeight: '21px', fontVariantNumeric: 'tabular-nums'}}>#{num}</span>}
            <div className="min-w-0 flex-1" style={{fontSize: 16, fontWeight: 600, lineHeight: '21px', letterSpacing: '-0.01em', color: ink, overflowWrap: 'anywhere'}}>
                {pieces.map(p => p.short || p.name).join('  ·  ')}
            </div>
            {sc.length > 0 && <span className="flex shrink-0 items-center justify-end" style={{gap: 2, color: sub, fontSize: 14, lineHeight: '21px'}}>{sc.map(n => <span key={n} role="img" title={n} aria-label={n} className={CLASS_2} style={{minWidth: 44, minHeight: 21}}>{occIcon(n) || n}</span>)}</span>}
        </div>
    );
}
function LookCollage({pieces, aiImages, dark, mediaKey, mergedWarm, showSource, collageLabel, quiet}: any) {
    const [names, setNames] = useState(false);
    const [mediaIndex, setMediaIndex] = useState(0);
    const mediaRef = useRef<HTMLDivElement>(null);
    const images: string[] = aiImages || [];
    useEffect(() => {setMediaIndex(0); if (mediaRef.current) mediaRef.current.scrollLeft = 0;}, [mediaKey]);
    const uppers = pieces.filter((p: Piece) => p.slot < 3);
    const lowers = pieces.filter((p: Piece) => p.slot === 3);
    const shoes = pieces.filter((p: Piece) => p.slot === 4);
    const extras = pieces.filter((p: Piece) => p.slot > 4);
    const main = uppers[0] || pieces[0];
    const accent = main?.accent || '#B8B0A4';
    const surface = mix(accent, SURFACE, 0.1);
    const leftCol = uppers.length ? uppers : lowers;
    const rightTop = uppers.length ? lowers : [];
    const layerFlex = (i: number, n: number) => (mergedWarm || n === 1 ? 1 : i === 0 ? 3 : 1.7);
    const overlay = (p: Piece) => {
        if (!showSource) return p.name;
        const where = p.source === 'Watchlist' ? 'Watchlist' : p.ordered ? 'Ordered' : 'Wardrobe';
        return `${p.name} · ${where}${(p as any).unclassified ? ' · unclassified' : ''}`;
    };
    return (
        <div className="relative">
            <div ref={mediaRef} aria-label={images.length ? 'Outfit images, swipe for all AI try-ons and wardrobe collage' : undefined} onScroll={e => {const el = e.currentTarget; if (images.length && el.clientWidth) setMediaIndex(Math.max(0, Math.min(images.length, Math.round(el.scrollLeft / el.clientWidth))));}} style={images.length ? {display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch'} as any : undefined}>
              {images.map((url, i) => <PhotoFrame key={i} url={url} alt={i === 1 ? "AI-generated try-on without the warm layer" : "AI-generated try-on of the complete outfit, all layers"} surface={surface} snap badge />)}
              <div style={images.length ? {flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start'} : undefined}>
            <div
                onClick={quiet ? undefined : () => setNames(n => !n)}
                aria-label={collageLabel || (mergedWarm ? "Wardrobe collage including warm layer" : "Wardrobe collage")}
                className="relative select-none overflow-hidden"
                style={{
                    borderRadius: 24,
                    background: surface,
                    aspectRatio: '1 / 1',
                    cursor: quiet ? 'default' : 'pointer',
                    boxShadow: dark
                        ? '0 16px 32px rgba(0,0,0,0.5)'
                        : '0 1px 2px rgba(0,0,0,0.04), 0 16px 32px -16px rgba(60,40,20,0.24)',
                }}
            >
                <div className="absolute inset-0 flex" style={{padding: 24, gap: 8}}>
                    <div className={CLASS_6} style={{gap: 8, flex: rightTop.length || shoes.length ? 1.45 : 1}}>
                        {leftCol.map((p: Piece, i: number) => (
                            <div key={p.id} className="flex min-h-0" style={{flex: layerFlex(i, leftCol.length)}}>
                                <Cut p={p} />
                            </div>
                        ))}
                    </div>
                    {(rightTop.length > 0 || shoes.length > 0 || extras.length > 0) && (
                        <div className={CLASS_6} style={{gap: 8, flex: 1}}>
                            {rightTop.map((p: Piece) => (
                                <div key={p.id} className="flex min-h-0" style={{flex: 7}}>
                                    <Cut p={p} />
                                </div>
                            ))}
                            {shoes.map((p: Piece) => (
                                <div key={p.id} className="flex min-h-0" style={{flex: 3}}>
                                    <Cut p={p} />
                                </div>
                            ))}
                            {extras.map((p: Piece) => (
                                <div key={p.id} className="flex min-h-0" style={{flex: 2}}>
                                    <Cut p={p} />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                {!quiet && names && (
                    <div
                        className="absolute rounded-2xl"
                        style={{
                            left: 16,
                            right: 16,
                            bottom: 16,
                            padding: '12px 16px',
                            fontSize: 13,
                            fontWeight: 500,
                            lineHeight: '20px',
                            background: 'rgba(255,255,255,0.86)',
                            backdropFilter: 'blur(14px)',
                            WebkitBackdropFilter: 'blur(14px)',
                            color: COLOR_1,
                        }}
                    >
                        {pieces.map((p: Piece) => (
                            <div key={p.id} className="truncate">
                                {overlay(p)}
                            </div>
                        ))}
                    </div>
                )}
            </div>
              </div>
            </div>
            {images.length > 0 && <div className={CLASS_7} aria-hidden="true" style={{left: 0, right: 0, bottom: 10, gap: 5}}>
                {Array.from({length: images.length + 1}, (_, i) => i).map(i => <span key={i} style={{width: 6, height: 6, borderRadius: 999, background: mediaIndex === i ? 'rgba(29,29,31,0.75)' : 'rgba(29,29,31,0.22)'}} />)}
            </div>}
        </div>
    );
}

// Presentation only: keep the stored links/signature grouped by role, but show
// the warm layer alongside the base in the same collage when the mode permits.
function collagePieces(base: Piece[], warm: Piece[], showWarm: boolean): Piece[] {
    if (!showWarm || !warm.length) return base;
    const seen = new Set(base.map(p => p.id));
    return [...base, ...warm.filter(p => {
        if (seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
    }).map(p => ({...p, slot: Math.min(p.slot, 2.5)}))];
}
const REJECTION_LABELS = ['Fit','Fabric','Color','Style','Matching','Other'];
function readRejections(r:any,f:any):string[]{return f?((r.getCellValue(f)||[]) as any[]).map(x=>x.name).filter(n=>REJECTION_LABELS.includes(n)):[];}
function rejectionCells(labels:string[],required=true){const valid=REJECTION_LABELS.filter(n=>labels.includes(n));if(required&&!valid.length)throw Error('Select at least one reason.');return valid.map(name=>({name}));}
function RejectionSheet({name,dark,initial=[],note='',onCancel,onSave,onUndo}:any){
 const [labels,setLabels]=useState<string[]>(initial),[value,setValue]=useState(note),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const ink=dark?COLOR_0:COLOR_1,bg=dark?COLOR_18:COLOR_9,track=dark?COLOR_7:COLOR_2,red=dark?COLOR_13:COLOR_14;
 const act=async(undo=false)=>{setBusy(true);setError('');try{if(undo)await onUndo();else{rejectionCells(labels);await onSave(labels,value);}onCancel();}catch(e:any){setError(e?.message||'Unable to save rejection.');}finally{setBusy(false);}};
 return <div style={{position:'fixed',inset:0,zIndex:150,background:'#0008',display:'flex',alignItems:'flex-end',justifyContent:'center',padding:'0 8px 72px'}} onClick={()=>!busy&&onCancel()}>
 <section role="dialog" aria-modal="true" aria-label="Why are you rejecting this?" onClick={e=>e.stopPropagation()} style={{width:'100%',maxWidth:440,maxHeight:'80vh',overflowY:'auto',background:bg,color:ink,borderRadius:22,padding:20,boxShadow:'0 8px 32px #0005'}}>
 <div style={{fontSize:20,fontWeight:700}}>Why are you rejecting this?</div><div style={{fontSize:13,opacity:.7,margin:'5px 0 16px'}}>{name} · Select one or more</div>
 <div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8}}>{REJECTION_LABELS.map(label=><button key={label} type="button" aria-pressed={labels.includes(label)} disabled={busy} onClick={()=>setLabels(prev=>prev.includes(label)?prev.filter(n=>n!==label):[...prev,label])} style={{minHeight:44,borderRadius:999,border:'1px solid '+(labels.includes(label)?red:track),color:labels.includes(label)?red:ink,background:labels.includes(label)?red+'22':track,fontWeight:600}}>{label}</button>)}</div>
 <textarea aria-label="Optional notes" placeholder="Notes (optional)" value={value} disabled={busy} onChange={e=>setValue(e.target.value)} rows={3} style={{display:'block',width:'100%',margin:'16px 0',borderRadius:12,background:track,color:ink,padding:12,fontSize:16}}/>
 {error&&<p role="alert" style={{color:red,fontSize:13}}>{error}</p>}
 <div style={{display:'flex',gap:8}}><button type="button" disabled={busy||!labels.length} onClick={()=>act()} style={{flex:1,minHeight:44,borderRadius:999,background:red,color:'white',fontWeight:700,opacity:(busy||!labels.length)?0.45:1}}>{onUndo?'Save reasons':'Reject'}</button><button type="button" disabled={busy} onClick={onCancel} style={{minHeight:44,padding:'0 20px',borderRadius:999,background:track,color:ink}}>Cancel</button></div>
 {onUndo&&<button type="button" disabled={busy} onClick={()=>act(true)} style={{width:'100%',minHeight:44,color:ink}}>Undo rejection</button>}
 </section></div>;
}
function OutfitCard({o, dark, ink, sub, canEdit, hasLock, hasNote, onReject, onUndoReject, onSaveNote, onLock, onEdit, canOverride, layers}: any) {
    const [insulFold, setInsulFold] = useState(false);
    const aiImages: string[] = o.aiImages || [];
    const [mode, setMode] = useState<null | 'down' | 'note'>(null);
    const [text, setText] = useState('');
    const [saving, setSaving] = useState(false);
    const rateable = canEdit && !!onReject && !o.isLocked;

    const pieces: Piece[] = collagePieces(o.pieces, o.warmPieces || [], !!layers.warm);
    const mergedWarm = pieces.length > o.pieces.length;

    const iconBtn = (on: boolean, tint: string) => ({
        width: 44,
        height: 44,
        borderRadius: 999,
        color: on ? tint : sub,
        background: 'transparent',
        transition: 'color 160ms ease',
    });
    const red = dark ? COLOR_13 : COLOR_14;
    const blue = dark ? COLOR_12 : COLOR_15;

    const open = (m: 'down' | 'note') => {
        setText(o.note || '');
        setMode(m);
    };
    const close = () => {
        setMode(null);
        setText('');
    };
    const submit = async () => {
        setSaving(true);
        try {
            await onSaveNote(text);
        } finally {
            setSaving(false);
            close();
        }
    };

    return (
        <article>
            <LookCollage pieces={pieces} aiImages={aiImages} dark={dark} mediaKey={`${o.record.id}|${aiImages.join('|')}`} mergedWarm={mergedWarm} />
            <LookTitle num={o.num} pieces={pieces} sc={o.sc} ink={ink} sub={sub} />

            {layers.insul && (
                <Layer
                    title="Insulated layer"
                    pieces={o.insulPieces}
                    gap="No insulated layer yet"
                    folded={insulFold}
                    onToggle={() => setInsulFold(f => !f)}
                    dark={dark}
                    ink={ink}
                    sub={sub}
                />
            )}

            {[...o.pieces,...o.warmPieces,...o.insulPieces].some((p: Piece)=>p.ordered) && <div style={{fontSize:12,color:'#D97706',padding:'4px'}}>Includes ordered garment(s)</div>}
            {(o.updatedBy || canEdit || o.isLocked) && (
                <div className="relative flex items-center justify-between" style={{marginTop: 0, gap: 6, padding: '0 4px'}}>
                    {o.updatedBy ? (
                        <span title={`Updated by ${o.updatedBy}`} aria-label={`Updated by ${o.updatedBy}`} className={CLASS_8} style={{gap: 6, minHeight: 44, color: sub, fontSize: 13, fontWeight: 500}}>
                            <span aria-hidden="true" className="flex shrink-0">{o.updatedBy.toLowerCase() === 'manual' ? <Icon name="person" size={17} /> : <Icon name="sparkles" size={17} />}</span>
                            <span className="truncate">{o.updatedBy}</span>
                        </span>
                    ) : <span />}
                    {canEdit ? (
                        <div className="flex shrink-0 items-center" style={{gap: 2}}>
                            {hasNote && (
                                <button aria-label={o.note ? 'Edit note' : 'Add a note'} title={o.note ? 'Edit note' : 'Add a note'} aria-expanded={mode === 'note'} disabled={saving || mode === 'down'} onClick={() => mode === 'note' ? close() : open('note')} className={CLASS_2} style={iconBtn(mode === 'note' || !!o.note, ink)}>
                                    <Icon name="note" size={19} filled={!!o.note} />
                                </button>
                            )}
                            {rateable && (
                                <button aria-label="Not for me" title="Not for me" aria-expanded={mode === 'down'} disabled={saving || mode === 'note'} onClick={() => mode === 'down' ? close() : open('down')} className={CLASS_2} style={iconBtn(mode === 'down', red)}>
                                    <Icon name="down" />
                                </button>
                            )}
                            {canOverride && !o.isLocked && (
                                <button aria-label="Edit outfit" title="Edit outfit" disabled={!!mode || saving} onClick={onEdit} className={CLASS_2} style={iconBtn(false, '#8E44AD')}>
                                    <Icon name="edit" />
                                </button>
                            )}
                            {hasLock && (
                                <button aria-label={o.isLocked ? 'Unlock' : 'Lock as final'} title={o.isLocked ? 'Unlock' : 'Lock as final'} aria-pressed={o.isLocked} disabled={!!mode || saving} onClick={onLock} className={CLASS_2} style={iconBtn(o.isLocked, blue)}>
                                    <Icon name={o.isLocked ? 'lock' : 'unlock'} filled={o.isLocked} />
                                </button>
                            )}
                        </div>
                    ) : o.isLocked ? <span title="Loved and frozen" aria-label="Locked" style={{color: blue}}><Icon name="lock" size={17} filled /></span> : null}
                </div>
            )}

            {mode==='down'&&<RejectionSheet name={o.num?'Outfit #'+o.num:o.name} dark={dark} initial={o.rejectionReasons} note={o.note} onCancel={close} onSave={(labels:string[],n:string)=>onReject(n,labels)} onUndo={onUndoReject}/>}
            {mode==='note' && (
                <div className="flex flex-col" style={{marginTop: 4, gap: 8}}>
                    <textarea
                        autoFocus
                        value={text}
                        onChange={e => setText(e.target.value)}
                        placeholder="Your note on this look"
                        rows={3}
                        className="rounded-2xl"
                        style={{
                            padding: 12,
                            background: dark ? COLOR_18 : COLOR_9,
                            color: ink,
                            border: `1px solid ${dark ? COLOR_19 : COLOR_20}`,
                            outline: 'none',
                            fontSize: 16,
                            fontFamily: UI_FONT,
                        }}
                    />
                    <div className="flex" style={{gap: 8}}>
                        <button
                            disabled={saving}
                            className="flex-1 rounded-full"
                            style={{
                                height: 44,
                                fontSize: 15,
                                fontWeight: 600,
                                color: dark ? COLOR_1 : COLOR_9,
                                background: ink,
                                opacity: saving ? 0.6 : 1,
                            }}
                            onClick={submit}
                        >
                            Save note
                        </button>
                        <button
                            className="rounded-full"
                            style={{height: 44, padding: '0 20px', fontSize: 15, fontWeight: 500, background: dark ? COLOR_7 : COLOR_2, color: ink}}
                            onClick={close}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </article>
    );
}

function Layer({title, pieces, gap, folded, onToggle, dark, ink, sub}: any) {
    const has = pieces.length > 0;
    const accent = (has && pieces[0].accent) || '#B8B0A4';
    return (
        <section style={{marginTop: 16}}>
            <button
                onClick={onToggle}
                aria-expanded={!folded}
                className="flex w-full items-center justify-between text-left"
                style={{minHeight: 44, padding: '0 4px', color: ink, background: 'transparent', border: 'none', cursor: 'pointer'}}
            >
                <span className="flex min-w-0 items-baseline" style={{gap: 8}}>
                    <span style={{fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: sub}}>{title}</span>
                    <span className="truncate" style={{fontSize: 15, fontWeight: 600, color: has ? ink : sub}}>
                        {has ? pieces.map((p: Piece) => p.short || p.name).join('  ·  ') : 'Gap'}
                    </span>
                </span>
                <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={sub} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                    style={{transform: folded ? 'rotate(-90deg)' : 'none', transition: 'transform 160ms ease', flexShrink: 0}} aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                </svg>
            </button>
            {!folded &&
                (has ? (
                    <div
                        className="flex select-none overflow-hidden"
                        style={{
                            borderRadius: 20,
                            background: mix(accent, SURFACE, 0.1),
                            aspectRatio: '2 / 1',
                            padding: 16,
                            gap: 8,
                            boxShadow: dark ? '0 10px 24px rgba(0,0,0,0.45)' : '0 1px 2px rgba(0,0,0,0.04), 0 12px 24px -14px rgba(60,40,20,0.22)',
                        }}
                    >
                        {pieces.map((p: Piece) => (
                            <div key={p.id} className="flex min-h-0 min-w-0 flex-1">
                                <Cut p={p} />
                            </div>
                        ))}
                    </div>
                ) : (
                    <div
                        className={CLASS_9}
                        style={{
                            borderRadius: 20,
                            aspectRatio: '3 / 1',
                            padding: 16,
                            border: `1.5px dashed ${dark ? COLOR_21 : 'rgba(0,0,0,0.18)'}`,
                            color: sub,
                            fontSize: 14,
                            fontWeight: 500,
                        }}
                    >
                        {gap}
                    </div>
                ))}
        </section>
    );
}

function Cut({p}: {p: Piece}) {
    if (!p.photo) {
        return (
            <div
                className="flex min-h-0 w-full flex-1 items-center justify-center rounded-2xl p-3 text-center"
                style={{border: "1.5px dashed rgba(0,0,0,0.15)", color: "rgba(0,0,0,0.55)", fontSize: 13}}
            >
                {p.short || p.name}
            </div>
        );
    }
    const b = p.box || [0, 0, 1, 1];
    const vx = b[0] * p.w;
    const vy = b[1] * p.h;
    const vw = (b[2] - b[0]) * p.w;
    const vh = (b[3] - b[1]) * p.h;
    const clipId = `c-${p.id}`;
    if (p.cut) {
        return (
            <div className={CLASS_10}>
                <svg
                    viewBox={`${vx} ${vy} ${vw} ${vh}`}
                    preserveAspectRatio="xMidYMid meet"
                    width="100%"
                    height="100%"
                    style={{display: 'block', overflow: 'hidden', filter: 'drop-shadow(0 8px 12px rgba(60,40,20,0.16))'}}
                    aria-label={p.short || p.name}
                    role="img"
                >
                    <defs>
                        <clipPath id={`${clipId}-box`}>
                            <rect x={vx} y={vy} width={vw} height={vh} />
                        </clipPath>
                        <clipPath id={clipId}>
                            <path d={p.cut} transform={`scale(${p.w / 1000} ${p.h / 1000})`} clipRule="evenodd" />
                        </clipPath>
                    </defs>
                    <g clipPath={`url(#${clipId}-box)`}>
                        <g clipPath={`url(#${clipId})`}>
                            <image href={p.photo} x={0} y={0} width={p.w} height={p.h} preserveAspectRatio="none" />
                        </g>
                    </g>
                </svg>
            </div>
        );
    }
    return (
        <div className={CLASS_10}>
            <svg
                viewBox={`${vx} ${vy} ${vw} ${vh}`}
                preserveAspectRatio="xMidYMid meet"
                width="100%"
                height="100%"
                style={{mixBlendMode: p.blend ? 'multiply' : 'normal', display: 'block', overflow: 'hidden'}}
                aria-label={p.short || p.name}
                role="img"
            >
                <defs>
                    <clipPath id={clipId}>
                        <rect x={vx} y={vy} width={vw} height={vh} rx={p.blend ? 0 : Math.min(vw, vh) * 0.08} />
                    </clipPath>
                </defs>
                <image
                    href={p.photo}
                    x={0}
                    y={0}
                    width={p.w}
                    height={p.h}
                    preserveAspectRatio="none"
                    clipPath={`url(#${clipId})`}
                />
            </svg>
        </div>
    );
}


// Full-screen editor for one look. Saving sets Last updated by to Manual.
function EditSheet({look, pool, occs, hasWarm, hasInsul, scenarioRecords, dark, onClose, onSave}: any) {
    const isCreate = !!look.isCreate;
    const [sel, setSel] = useState<any>(() => ({
        items: look.pieces.map((p: any) => p.id),
        warm: look.warmPieces.map((p: any) => p.id),
        insul: look.insulPieces.map((p: any) => p.id),
        occ: look.occ || '',
        name: '',
        scenarioId: '',
    }));
    const matching = (scenarioRecords || []).filter((x: any) => x.occ === sel.occ);
    const scenarioId = matching.length === 1 ? matching[0].id : sel.scenarioId;
    const ready = !!sel.items.length && (!isCreate || (!!sel.occ && matching.some((x: any) => x.id === scenarioId)));
    const [adding, setAdding] = useState<string | null>(null);
    const [q, setQ] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const ink = dark ? COLOR_0 : COLOR_1;
    const sub = dark ? COLOR_5 : COLOR_6;
    const bg = dark ? COLOR_3 : COLOR_4;
    const card = dark ? COLOR_18 : COLOR_9;
    const line = dark ? COLOR_19 : COLOR_20;
    const accent = '#8E44AD';
    const byId: Record<string, any> = {};
    pool.forEach((p: any) => (byId[p.id] = p));
    const groups = [
        {key: 'items', title: 'Pieces', hint: 'Upper body, lower body and footwear', types: ['Base', 'Dress Jacket', 'Shoes', '']},
        hasWarm && {key: 'warm', title: 'Warm layer', hint: 'Worn over the base at 45–60°F', types: ['Warm']},
        hasInsul && {key: 'insul', title: 'Insulated layer', hint: 'Coat or jacket under 45°F', types: ['Insulation']},
    ].filter(Boolean) as any[];
    const remove = (k: string, id: string) => setSel((s: any) => ({...s, [k]: s[k].filter((x: string) => x !== id)}));
    const add = (k: string, id: string) => {
        setSel((s: any) => ({...s, [k]: s[k].includes(id) ? s[k] : s[k].concat(id)}));
        setAdding(null);
        setQ('');
    };
    const save = async () => {
        if (!ready) return;
        setBusy(true);
        setErr('');
        try {
            await onSave({...sel, scenarioId});
            onClose();
        } catch (e: any) {
            setErr(e?.message || "That didn't save. Try again.");
        } finally {
            setBusy(false);
        }
    };
    const label = (p: any) => (p ? p.short || p.name : 'Unknown piece');
    const thumb = (p: any, size: number) => (
        <div
            className="shrink-0 overflow-hidden"
            style={{width: size, height: size, borderRadius: 12, background: SURFACE, display: 'flex', alignItems: 'center', justifyContent: 'center'}}
        >
            {p && p.photo ? (
                <img src={p.photo} alt="" style={{width: '100%', height: '100%', objectFit: 'contain'}} />
            ) : (
                <span style={{fontSize: 11, color: '#8A8A8E'}}>No photo</span>
            )}
        </div>
    );
    const head = (txt: string) => (
        <div style={{fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: sub, padding: '12px 4px 4px'}}>{txt}</div>
    );
    const picker = (gr: any) => {
        const words = q.trim().toLowerCase();
        const cand = pool
            .filter((p: any) => p.kept && ![...sel.items, ...sel.warm, ...sel.insul].includes(p.id) && (!isCreate || gr.types.includes(p.type)))
            .filter((p: any) => !words || `${p.name} ${p.short || ''} ${p.type}`.toLowerCase().includes(words));
        const byLabel = (x: any, y: any) => label(x).localeCompare(label(y));
        const fit = cand.filter((p: any) => gr.types.includes(p.type)).sort(byLabel);
        const rest = cand.filter((p: any) => !gr.types.includes(p.type)).sort(byLabel);
        const row = (p: any) => (
            <button
                key={p.id}
                onClick={() => add(gr.key, p.id)}
                className={CLASS_11}
                style={{gap: 12, padding: '8px 4px', minHeight: 56, borderBottom: `0.5px solid ${line}`, color: ink}}
            >
                {thumb(p, 44)}
                <div className="min-w-0 flex-1">
                    <div className="truncate" style={{fontSize: 15, fontWeight: 500}}>
                        {label(p)}
                    </div>
                    <div className="truncate" style={{fontSize: 12, color: sub}}>
                        {[p.type || 'No type', p.mode && p.mode !== 'All' ? p.mode : ''].filter(Boolean).join(' · ')}
                    </div>
                </div>
                <span style={{fontSize: 22, color: accent, fontWeight: 400}}>+</span>
            </button>
        );
        return (
            <div className="rounded-2xl" style={{marginTop: 8, background: card, border: `1px solid ${line}`, padding: '8px 12px 12px'}}>
                <div className={CLASS_4} style={{gap: 8}}>
                    <input
                        autoFocus
                        value={q}
                        onChange={x => setQ(x.target.value)}
                        placeholder="Search your wardrobe"
                        style={{flex: 1, height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${line}`, background: bg, color: ink, fontSize: 16, outline: 'none', fontFamily: UI_FONT}}
                    />
                    <button
                        onClick={() => {
                            setAdding(null);
                            setQ('');
                        }}
                        style={{height: 40, padding: '0 8px', color: sub, fontSize: 15}}
                    >
                        Done
                    </button>
                </div>
                <div style={{maxHeight: 360, overflowY: 'auto', marginTop: 4}}>
                    {fit.length > 0 && head(gr.title)}
                    {fit.map(row)}
                    {rest.length > 0 && head('Other pieces')}
                    {rest.map(row)}
                    {!cand.length && <div style={{padding: 16, color: sub, fontSize: 14, textAlign: 'center'}}>Nothing matches</div>}
                </div>
            </div>
        );
    };
    return (
        <div role="dialog" aria-modal="true" aria-label={isCreate ? 'Add outfit' : 'Edit outfit'} className="fixed inset-0 overflow-y-auto" style={{zIndex: 100, background: bg, color: ink, fontFamily: UI_FONT, fontSize: 15}}>
            <div
                className="sticky top-0"
                style={{
                    zIndex: 2,
                    background: dark ? 'rgba(17,17,19,0.92)' : 'rgba(250,250,248,0.92)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    borderBottom: `0.5px solid ${line}`,
                }}
            >
                <div className={CLASS_12} style={{maxWidth: 440, height: 52}}>
                    <button onClick={onClose} disabled={busy} style={{minHeight: 44, color: sub, fontSize: 16}}>
                        Cancel
                    </button>
                    <div style={{fontSize: 17, fontWeight: 600}}>{isCreate ? 'New outfit' : look.num ? `Edit #${look.num}` : 'Edit outfit'}</div>
                    <button
                        onClick={save}
                        disabled={busy || !ready}
                        style={{minHeight: 44, color: accent, fontSize: 16, fontWeight: 700, opacity: busy || !ready ? 0.4 : 1}}
                    >
                        {busy ? 'Saving…' : 'Save'}
                    </button>
                </div>
            </div>
            <div className={CLASS_13} style={{maxWidth: 440, gap: 28, paddingTop: 16, paddingBottom: 48}}>
                <OwnerLine />
                {occs.length > 0 && (
                    <section>
                        <div style={{fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: sub, marginBottom: 8}}>Occasion</div>
                        <div className="flex flex-wrap" style={{gap: 8}}>
                            {occs.map((o: string) => (
                                <button
                                    key={o}
                                    onClick={() => setSel((s: any) => ({...s, occ: o, scenarioId: ''}))}
                                    aria-pressed={sel.occ === o}
                                    className="rounded-full"
                                    style={{
                                        minHeight: 36,
                                        padding: '0 14px',
                                        fontSize: 14,
                                        fontWeight: 500,
                                        border: `1px solid ${sel.occ === o ? accent : line}`,
                                        background: sel.occ === o ? (dark ? 'rgba(142,68,173,0.3)' : 'rgba(142,68,173,0.1)') : card,
                                        color: ink,
                                    }}
                                >
                                    {`${occIcon(o)} ${o}`.trim()}
                                </button>
                            ))}
                        </div>
                    </section>
                )}
                {isCreate && <section>
                    <label style={{display: 'block', fontSize: 13, fontWeight: 700, color: sub, marginBottom: 8}}>Scenario
                        <select value={scenarioId} disabled={!sel.occ} onChange={e => setSel((s: any) => ({...s, scenarioId: e.target.value}))} style={{display: 'block', width: '100%', minHeight: 44, marginTop: 8, background: card, color: ink, border: '1px solid ' + line, borderRadius: 12, padding: '0 12px'}}>
                            <option value="">Select scenario</option>{matching.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                    </label>
                    {sel.occ && !matching.length && <div style={{fontSize: 13, color: sub}}>No active scenario for this occasion. Add one in Dressing Scenarios first.</div>}
                    <label style={{display: 'block', fontSize: 13, fontWeight: 700, color: sub, marginTop: 16}}>Outfit name (optional)
                        <input value={sel.name} onChange={e => setSel((s: any) => ({...s, name: e.target.value}))} placeholder="Automatically named if blank" style={{display: 'block', width: '100%', minHeight: 44, marginTop: 8, background: card, color: ink, border: '1px solid ' + line, borderRadius: 12, padding: '0 12px'}} />
                    </label>
                </section>}
                {groups.map(gr => (
                    <section key={gr.key}>
                        <div className={CLASS_14} style={{marginBottom: 8}}>
                            <div style={{fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: sub}}>{gr.title}</div>
                            <div style={{fontSize: 12, color: sub}}>{gr.hint}</div>
                        </div>
                        <div className="flex flex-col rounded-2xl" style={{background: card, border: `1px solid ${line}`, padding: '4px 12px'}}>
                            {sel[gr.key].map((id: string) => {
                                const p = byId[id];
                                return (
                                    <div key={id} className={CLASS_4} style={{gap: 12, padding: '8px 0', borderBottom: `0.5px solid ${line}`}}>
                                        {thumb(p, 52)}
                                        <div className="min-w-0 flex-1 truncate" style={{fontSize: 15, fontWeight: 500}}>
                                            {label(p)}
                                        </div>
                                        <button
                                            aria-label={`Remove ${label(p)}`}
                                            onClick={() => remove(gr.key, id)}
                                            className="flex items-center justify-center rounded-full"
                                            style={{width: 36, height: 36, color: sub, fontSize: 20}}
                                        >
                                            ×
                                        </button>
                                    </div>
                                );
                            })}
                            {!sel[gr.key].length && (
                                <div style={{padding: '12px 0', color: sub, fontSize: 14}}>{gr.key === 'items' ? 'Add at least one piece' : 'None'}</div>
                            )}
                            {adding !== gr.key && (
                                <button
                                    onClick={() => {
                                        setAdding(gr.key);
                                        setQ('');
                                    }}
                                    className="text-left"
                                    style={{minHeight: 44, color: accent, fontSize: 15, fontWeight: 600}}
                                >
                                    + Add a piece
                                </button>
                            )}
                        </div>
                        {adding === gr.key && picker(gr)}
                    </section>
                ))}
                {err && <div style={{color: dark ? COLOR_13 : COLOR_14, fontSize: 14}}>{err}</div>}
                <p style={{fontSize: 13, color: sub, lineHeight: '18px'}}>
                    Saved as Manual. Lock the outfit if you want it frozen for future outfit runs.
                </p>
            </div>
        </div>
    );
}

// Tables and fields are found by name (see schema/wardrobe-base.schema.json), so the same
// code runs on any base built from the model. An ID also works.
function tableIn(base: any, key: string) {
    return base.getTableByIdIfExists?.(key) || base.getTableByNameIfExists?.(key) || null;
}
function fieldIn(table: any, key: string) {
    if (!table || !key) return null;
    return table.getFieldByIdIfExists?.(key) || table.getFieldByNameIfExists?.(key) || null;
}

const OUTFITS = 'Outfits';
const WARDROBE = 'My Wardrobe';
const F = {
    // Shopping Shortlist
    decision: 'Decision',
    passReason: 'Pass reason',
    decidedOn: 'Decided on',
    images: 'Images',
    brand: 'Brand',
    price: 'Price',
    currency: 'Currency',
    reason: 'Reason',
    url: 'Product URL',
    category: 'Category',
    type: 'Type',
    wmode: 'Weather mode',
    short: 'Short name',
    crop: 'Collage crop',
    cutout: 'Collage cutout',
    // Outfits
    num: 'No.',
    occasion: 'Occasion',
    items: 'Wardrobe Items',
    warm: 'Warm layer',
    insul: 'Insulation',
    picks: 'Shopping picks',
    retired: 'Retired',
    reject: 'Reject',
    // My Wardrobe
    wPhotos: 'Photos',
    wCategory: 'Category',
    wCrop: 'Collage crop',
    wCutout: 'Collage cutout',
    wShort: 'Short name',
    wMode: 'Weather mode',
};
const SC_ORDER = ['Home', 'Office', 'Casual outing', 'Formal outing', 'Event', 'Workout', 'Outdoor activity'];
const STATES = ['To decide', 'Liked', 'Passed'];

function today() {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const str = (r: any, f: any) => (f ? r.getCellValueAsString(f).trim() : '');

function toPiece(r: any, f: {photos: any; category: any; crop: any; cutout: any; short: any; mode: any; type?: any}): Piece {
    const att = (f.photos ? (r.getCellValue(f.photos) as any[]) : null) || [];
    const first = att[0];
    const th = first?.thumbnails?.large;
    const cat = str(r, f.category).toLowerCase();
    const type = f.type ? str(r, f.type) : '';
    const short = str(r, f.short) || null;
    let slot = type === 'Dress Jacket' ? 1 : SLOT[cat];
    if (slot === undefined) {
        if (type === 'Insulation') slot = 0;
        else if (type === 'Warm') slot = 1;
        else if (type === 'Shoes') slot = 4;
        else slot = /short|pant|trouser|jean/i.test(`${short} ${r.name}`) ? 3 : 2;
    }
    return {
        id: r.id,
        name: r.name,
        photo: first ? th?.url || first.url : null,
        w: th?.width || first?.width || 1000,
        h: th?.height || first?.height || 1000,
        slot,
        ...parseCrop(str(r, f.crop)),
        cut: str(r, f.cutout) || null,
        short,
        mode: str(r, f.mode) || 'All',
        isShorts: isShortsPiece(cat, r.name, short || ''),
    };
}

function attachmentUrls(value: any): string[] {
    return ((value || []) as any[]).map((a: any) => a?.thumbnails?.large?.url || a?.url).filter(Boolean);
}
function formatPrice(price: string, currency: string) {
    const symbols: Record<string, string> = {USD:'$',GBP:'£',EUR:'€',JPY:'¥',CNY:'¥',INR:'₹',KRW:'₩',CHF:'Fr',SEK:'kr',NOK:'kr',DKK:'kr',AUD:'A$',CAD:'C$',NZD:'NZ$',SGD:'S$',HKD:'HK$',MXN:'MX$',BRL:'R$',ZAR:'R',PLN:'zł',TRY:'₺',THB:'฿',RUB:'₽',ILS:'₪',PHP:'₱',CZK:'Kč',HUF:'Ft'};
    const symbolFrom = (text: string, code: string) => {
        const named = symbols[(code || '').trim().toUpperCase()];
        if (named) return named;
        for (const iso of String(text || '').toUpperCase().match(/\b[A-Z]{3}\b/g) || []) if (symbols[iso]) return symbols[iso];
        const mark = String(text || '').match(/NZ\$|HK\$|A\$|C\$|S\$|MX\$|R\$|[$£€¥₹₩₺฿₽₪₱]|zł|\bFr\b|\bkr\b/);
        return mark ? mark[0] : '';
    };
    const amount = (text: string, symbol: string) => {
        const m = String(text || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
        if (!m) return '';
        const n = Number(m[0]);
        if (!Number.isFinite(n)) return '';
        const abs = Math.abs(n);
        const body = Math.round(abs * 100) % 100 ? abs.toFixed(2) : String(Math.round(abs));
        return (n < 0 ? '-' : '') + symbol + body;
    };
    let text = String(price || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    let wasText = '';
    const sale = text.match(/\s*(?:\(\s*sale\s*,\s*was\s+([^)]+)\)|(?:^|[·|])\s*sale\s*·\s*was\s+(.+)|[·|]\s*was\s+(.+))\s*$/i);
    if (sale) {
        wasText = (sale[1] || sale[2] || sale[3] || '').trim();
        text = text.slice(0, sale.index).replace(/[\s·|,]+$/g, '').trim();
    }
    const base = symbolFrom(`${text} ${wasText}`, currency) || '$';
    const now = amount(text, symbolFrom(text, currency) || base);
    const was = wasText ? amount(wasText, symbolFrom(wasText, currency) || base) : '';
    return now ? {now, was} : null;
}
function watchlistActive(status: string, legacy: string) {
    return status === 'Promoting' || status === 'Watchlisted' || (!['purchased','archived','passed','removed','bought','owned','moved','kept'].includes(status.toLowerCase()) && legacy !== 'Passed');
}
function itemDecisionPatch(action: string, status: string, reason: string, date: string, decision: string) {
    const current = (status || '').trim();
    const purchase = /^(purchased|bought|owned|moved|kept)$/i.test(current);
    const promoting = current === 'Promoting';
    if (action === 'like') {
        const fields: any = {Decision: {name: 'Liked'}, 'Pass reason': '', 'Decided on': date};
        if (!purchase && !promoting && current !== 'Watchlisted') fields.Status = 'Watchlisted';
        return fields;
    }
    if (action === 'pass') {
        const fields: any = {Decision: {name: 'Passed'}, 'Pass reason': String(reason || '').replace(/\s+/g, ' ').trim(), 'Decided on': date};
        if (!purchase && !promoting && current !== 'Archived') fields.Status = 'Archived';
        return fields;
    }
    if (action !== 'clear') throw new Error('Unknown item decision.');
    const fields: any = {Decision: null, 'Pass reason': '', 'Decided on': null};
    if (decision === 'Passed' && /^(archived|passed|removed)$/i.test(current)) fields.Status = 'Watchlisted';
    return fields;
}
function itemListMark(status: string, decision: string, active: boolean) {
    const bits: string[] = [];
    if (status === 'Promoting') bits.push('Move pending');
    else if (!active) bits.push(decision === 'Passed' ? 'Passed' : (status || 'Archived'));
    if (decision === 'Liked') bits.push('Liked');
    else if (decision === 'Passed' && active) bits.push('Passed');
    return bits.length ? ' · ' + bits.join(' · ') : '';
}
function watchSlidePlan(photoCount: number, tryOnCounts: number[]) {
    const slides: {kind: string; look: number; index: number}[] = [];
    for (let i = 0; i < photoCount; i++) slides.push({kind: 'photo', look: -1, index: i});
    tryOnCounts.forEach((n, look) => {
        slides.push({kind: 'collage', look, index: 0});
        for (let i = 0; i < n; i++) slides.push({kind: 'tryon', look, index: i});
    });
    return slides;
}
function itemDecisionNote(status: string, decision: string, active: boolean) {
    if (decision === 'Passed' && status === 'Promoting') return 'Passed. The wardrobe move is still pending.';
    if (decision === 'Passed' && !active && !/^(purchased|bought|owned|moved|kept)$/i.test(status)) return 'Passed items stay under Archived.';
    return '';
}
function watchlistRole(type: string) {
    return type === 'Warm' ? 'Warm layer' : type === 'Insulation' ? 'Insulation' :
        ['Base','Dress Jacket','Shoes'].includes(type) ? 'Wardrobe Items' : '';
}
function watchlistJudgment(locked: boolean, reject: boolean) {
    return locked && reject ? 'Invalid' : locked ? 'Locked' : reject ? 'Rejected' : 'Pending';
}
function watchlistCounts(looks: any[]) {
    const distinct = new Map<string,any>(); const counts = {Locked:0, Rejected:0, Pending:0, conditional:0}, rank:Record<string,number>={Locked:3,Rejected:2,Pending:1};
    for (const look of looks) {
        if (!rank[look.judgment] || (look.retired && look.judgment === 'Pending')) continue;
        const key=look.compositionKey||look.record.id, prev=distinct.get(key);
        if (!prev || rank[look.judgment]>rank[prev.judgment]) distinct.set(key,look);
    }
    for (const look of distinct.values()){
        counts[look.judgment as 'Locked'|'Rejected'|'Pending']++;
        if (look.judgment === 'Locked' && look.pickIds.length > 1) counts.conditional++;
    }
    return counts;
}
function conciseValue(text: string) {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean || /no approved outfits/i.test(clean) || /lock a look you would actually wear/i.test(clean)) return '';
    if (clean.length <= 220) return clean;
    const cut = clean.slice(0, 220);
    const sp = cut.lastIndexOf(' ');
    return ((sp > 140 ? cut.slice(0, sp) : cut).replace(/[.,;:\s]+$/, '')) + '…';
}
function recommendationValue(reason: string) {
    const marked = (reason || '').replace(/\r\n/g, '\n').match(/(?:^|\n)[ \t]*Value:[ \t]*([\s\S]*)$/i);
    if (!marked) return '';
    return conciseValue(marked[1].split(/\n+[ \t]*[A-Z][\w]*(?:[ \t]+[\w]+)*(?:[ \t]*\([^)\n]*\))?[ \t]*:|\s+Discovery\s*\(/i)[0]);
}
function watchlistVerdict(p: any, _counts?: any) {
    const label = p.recommendation === 'Buy' ? 'Buy' : p.recommendation === 'No buy' ? 'No buy' : '';
    return {label, explanation: recommendationValue(p.reason || '')};
}
function availableLooks(looks: any[]) {
    return (looks || []).filter(look => look && look.judgment !== 'Rejected' && look.judgment !== 'Invalid');
}
function scenarioOutfitCounts(stored: string[], looks: any[]) {
    const names: string[] = [], seen = new Set<string>();
    for (const raw of stored || []) {
        const name = String(raw || '').trim();
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        names.push(name);
    }
    const rank: Record<string, number> = {Locked: 3, Pending: 1};
    const available = availableLooks(looks).filter(look => !(look.retired && look.judgment === 'Pending'));
    return names.map(name => {
        const key = name.toLowerCase();
        const distinct = new Map<string, any>();
        for (const look of available) {
            if (!(look.sc || []).some((s: string) => String(s || '').trim().toLowerCase() === key)) continue;
            const id = look.compositionKey || look.record?.id;
            const prev = distinct.get(id);
            if (!prev || (rank[look.judgment] || 0) > (rank[prev.judgment] || 0)) distinct.set(id, look);
        }
        return {name, count: distinct.size};
    });
}
function proposedScenarios(stored: string[], looks: any[]) {
    const distinct = (names: string[]) => {
        const out: string[] = [], seen = new Set<string>();
        for (const raw of names) {
            const name = String(raw || '').trim();
            const key = name.toLowerCase();
            if (!name || seen.has(key)) continue;
            seen.add(key);
            out.push(name);
        }
        return out;
    };
    const tagged = distinct(stored || []);
    if (tagged.length) return tagged;
    const fromLooks: string[] = [];
    for (const look of availableLooks(looks)) for (const name of look.sc || []) fromLooks.push(name);
    return distinct(fromLooks);
}
function sourceCaption(pieces: any[]) {
    const seen = new Set<string>();
    const parts: string[] = [];
    for (const piece of pieces) {
        if (!piece || seen.has(piece.id)) continue;
        seen.add(piece.id);
        const where = piece.source === 'Watchlist' ? 'Watchlist' : piece.ordered ? 'Wardrobe · Ordered' : 'Wardrobe';
        parts.push(`${piece.short || piece.name} · ${where}${piece.unclassified ? ' · unclassified' : ''}`);
    }
    return parts.join('  ·  ');
}
const OUT_OF_STYLE = 'Out of style';
const WARDROBE_STATUS = {status: ['Kept']};
function wardrobeInUse(status: string, acquisition: string) {
    const st = (status || '').trim();
    return !st || st === 'Kept' || (st === 'Unconfirmed' && acquisition === 'Ordered');
}
function wardrobeStyleBucket(status: string, acquisition: string) {
    const st = (status || '').trim();
    if (st === OUT_OF_STYLE) return OUT_OF_STYLE;
    return wardrobeInUse(st, acquisition) ? 'Kept' : '';
}
function stylePiecePatch(action: string, status: string, note: string) {
    const current = (status || '').trim();
    const owned = !current || current === 'Kept' || current === OUT_OF_STYLE;
    if (action === 'out') {
        if (!owned) throw new Error('Only a kept piece can be marked out of style.');
        const fields: any = {Reject: true, 'Reject reason': String(note || '').replace(/\s+/g, ' ').trim()};
        if (current !== OUT_OF_STYLE) fields.Status = OUT_OF_STYLE;
        return fields;
    }
    if (action === 'restore') {
        const fields: any = {Reject: false};
        if (current === OUT_OF_STYLE) fields.Status = 'Kept';
        return fields;
    }
    throw new Error('Unknown piece style action.');
}
const idsOf=(r:any,f:any):string[] => f ? ((r.getCellValue(f)||[]) as any[]).map(l=>l.id || l) : [];
const purchaseSource=(r:any,wardrobe:any) => idsOf(r,fieldIn(wardrobe,'Watchlist source'));
function Shop({shop, outfits, wardrobe, terms, activeTab, exploreIds}: any) {
    const family=useContext(FamilyContext);
    const {colorScheme}=useColorScheme();
    const dark=colorScheme==='dark', ink=dark?COLOR_0:COLOR_1, sub=dark?COLOR_5:COLOR_6, track=dark?COLOR_7:COLOR_2, pageBg=dark?COLOR_3:COLOR_4;
    const t={dark,ink,sub,track,pill:dark?COLOR_8:COLOR_9,pageBg};
    const sf=(n:string)=>fieldIn(shop,n), of=(n:string)=>fieldIn(outfits,n), wf=(n:string)=>fieldIn(wardrobe,n);
    const pickRecords=useScopedRecords(shop), outfitRecords=useScopedRecords(outfits), wardrobeRecords=useScopedRecords(wardrobe), termRecords=useScopedRecords(terms);
    const occAlias:Record<string,string>=terms?readOccasionTerms(terms,termRecords).aliases:{};
    const [openId,setOpenId]=useState<string|null>(null), [openTab,setOpenTab]=useState('outfits'), [adding,setAdding]=useState(false), [message,setMessage]=useState('');
    const [query,setQuery]=useState(''),[values,setValues]=useState<any>({status:['Watchlist']});
    const wById:Record<string,Piece>={}, physicalById:Record<string,string>={};
    for(const r of wardrobeRecords){const from=purchaseSource(r,wardrobe);physicalById[r.id]=from.length===1?'p:'+from[0]:'w:'+r.id;}
    for(const r of wardrobeRecords) wById[r.id]={...toPiece(r,{photos:wf(F.wPhotos),category:wf(F.wCategory),crop:wf(F.wCrop),cutout:wf(F.wCutout),short:wf(F.wShort),mode:wf(F.wMode),type:wf('Layer')}),source:'Wardrobe',ordered:str(r,wf('Acquisition status'))==='Ordered' && str(r,wf('Status'))==='Unconfirmed'};
    const picks=pickRecords.map(r=>({record:r,piece:{...toPiece(r,{photos:sf(F.images),category:sf(F.category),crop:sf(F.crop),cutout:sf(F.cutout),short:sf(F.short),mode:sf(F.wmode),type:sf(F.type)}),source:'Watchlist' as const},photos:attachmentUrls(sf(F.images)?r.getCellValue(sf(F.images)):[]),type:str(r,sf(F.type)),brand:str(r,sf(F.brand)),color:str(r,sf('Color')),size:str(r,sf('Size')),category:str(r,sf(F.category)),price:formatPrice(str(r,sf(F.price)),str(r,sf(F.currency)))||formatPrice(str(r,sf('Legacy Price')),str(r,sf(F.currency))),storedScenarios:sf('Scenario preference')?((r.getCellValue(sf('Scenario preference'))||[]) as any[]).map(c=>occAlias[c.name]||c.name):[],notes:sf('Notes')?r.getCellValueAsString(sf('Notes')):'',recommendation:str(r,sf('Recommendation')),reason:str(r,sf(F.reason)),url:str(r,sf(F.url)),decision:str(r,sf(F.decision)),passReason:sf(F.passReason)?r.getCellValue(sf(F.passReason))||'':'',rejectionReasons:readRejections(r,sf('Rejection reasons')),status:str(r,sf('Status')),active:watchlistActive(str(r,sf('Status')),str(r,sf(F.decision)))}));
    const pById:Record<string,any>=Object.fromEntries(picks.map(p=>[p.record.id,p]));
    const imageField=of('On-person image'), sigField=of('On-person image signature');
    const looks=outfitRecords.filter(r=>idsOf(r,of(F.picks)).length || idsOf(r,of('Watchlist origins')).length).map(r=>{
        const pickIds=idsOf(r,of(F.picks)), origins=Array.from(new Set([...pickIds,...idsOf(r,of('Watchlist origins'))]));
        const pp=pickIds.map(id=>pById[id]).filter(Boolean);
        const fromW=(name:string)=>idsOf(r,of(name)).map(id=>wById[id]).filter(Boolean);
        const role=(name:string)=>pp.filter(p=>watchlistRole(p.type)===name).map(p=>p.piece);
        const pieces=[...fromW(F.items),...role(F.items)].sort((a,b)=>a.slot-b.slot);
        const warmPieces=[...fromW(F.warm),...role(F.warm)], insulPieces=[...fromW(F.insul),...role(F.insul)];
        const otherPieces=pp.filter(p=>!watchlistRole(p.type)).map(p=>p.piece);
        const rawOcc=str(r,of(F.occasion)), occ=occAlias[rawOcc]||rawOcc;
        const linked=of('Dressing Scenarios')?((r.getCellValue(of('Dressing Scenarios'))||[]) as any[]).map((s:any)=>s.name).filter(Boolean):[];
        const compositionKey=JSON.stringify([pieces,warmPieces,insulPieces,otherPieces].map(group=>Array.from(new Set(group.map((p:Piece)=>p.source==='Watchlist'?'p:'+p.id:physicalById[p.id]||'w:'+p.id))).sort()));
        const note=of('Reject reason')?(r.getCellValue(of('Reject reason')) as string)||'':'';
        const groups=[F.items,F.warm,F.insul].map(name=>idsOf(r,of(name)).map((id:string)=>({id})));
        const aiImages=imageField&&sigField?tryOnUrls(r.getCellValueAsString(sigField),note,(r.getCellValue(imageField) as any[])||[],warmPieces.length>0,...groups,pickIds.map((id:string)=>({id}))):[];
        return {compositionKey,record:r,num:Number(r.getCellValue(of(F.num)))||0,sc:occ?[occ]:linked,pickIds,origins,pieces,warmPieces,insulPieces,otherPieces,aiImages,judgment:watchlistJudgment(!!r.getCellValue(of('Locked')),!!r.getCellValue(of(F.reject))),note,rejectionReasons:readRejections(r,of('Rejection reasons')),retired:!!r.getCellValue(of(F.retired)),updatedBy:of('Last updated by')?r.getCellValueAsString(of('Last updated by')).trim():''};
    }).sort((a,b)=>a.num-b.num);
    const looksFor=(id:string)=>looks.filter(l=>l.origins.includes(id) && (!l.retired || l.judgment==='Rejected'||l.judgment==='Locked'));
    const saveLook=async(o:any,judgment:string,note:string,labels?:string[])=>{
        const fields:any={};
        if(judgment!==o.judgment){fields.Locked=judgment==='Locked';if(o.judgment!=='Locked') fields.Reject=judgment==='Rejected';}
        if(note!==o.note) fields['Reject reason']=note;
        if(labels)fields['Rejection reasons']=rejectionCells(labels);
        else if(judgment!==o.judgment&&judgment!=='Rejected')fields['Rejection reasons']=[];
        else if(judgment==='Rejected'&&judgment!==o.judgment)throw Error('Select at least one reason.');
        if(Object.keys(fields).length) await scopedUpdate(family,outfits,o.record,fields);
        if(labels||judgment!==o.judgment&&o.judgment==='Rejected')await auditRejection(family,outfits,o.record,labels?'Reject look':'Undo rejection',labels||[],note);
    };
    const all=picks.map(p=>{const ls=looksFor(p.record.id);p.scenarios=proposedScenarios(p.storedScenarios,ls);p.scenarioCounts=scenarioOutfitCounts(p.storedScenarios,ls);const counts=watchlistCounts(ls),verdict=watchlistVerdict(p,counts);return {p,ls,counts,verdict,status:p.active?'Watchlist':/^(purchased|bought|owned|moved|kept)$/i.test(p.status)?'Purchased':'Archived',rec:verdict.label,category:canonicalCategory(p.category)};}).sort((a,b)=>b.counts.Locked-a.counts.Locked||a.p.record.name.localeCompare(b.p.record.name));
    const groups=[
      {key:'status',label:'Status',options:[option('Watchlist','bookmark'),option('Purchased','bag'),option('Archived','archive')],match:(x:any,k:string)=>x.status===k},
      {key:'rec',label:'Recommendation',options:[option('Buy','check'),option('No buy','close')],match:(x:any,k:string)=>x.rec===k},
      {key:'category',label:'Category',options:GARMENT_CATEGORIES.map(n=>option(n,categoryGlyph(n))),match:(x:any,k:string)=>x.category===k},
      {key:'approval',label:'Outfit approval',options:[option('Locked','lock','At least one accepted look'),option('None','unlock','No accepted looks')],match:(x:any,k:string)=>k==='Locked'?x.counts.Locked>0:x.counts.Locked===0}
    ];
    const searched=all.filter(x=>(!exploreIds||exploreIds.includes(x.p.record.id))&&matchesSearch([x.p.record.name,x.p.piece.short,x.p.brand,x.p.category,x.p.color,x.p.size,x.p.notes,...(x.p.scenarios||[])].join(' '),query));
    const active=filtered(searched,groups,values);
    const open=openId?pById[openId]:null;
    const back=()=>{setOpenId(null);setAdding(false);};
    const shell={minHeight:'100vh',background:pageBg,color:ink,fontFamily:UI_FONT,fontSize:15} as any;
    const btn={minHeight:44,borderRadius:14,fontSize:14,fontWeight:600,padding:'8px 14px',background:track,color:ink,border:0};
    const canAdd=!exploreIds&&shop.hasPermissionToCreateRecords() && !!sf('Notes') && !!sf('Status');
    const saveNew=async(v:any,file:File|null)=>{
        if(!v.Product.trim())throw new Error('Enter the product name.');
        if(v.Category&&!canonicalCategory(v.Category))throw new Error('Choose a garment category.');
        const current=latestFamily(family);
        const duplicate=(current.records[shop.name]||[]).find((r:any)=>owns(shop,r,family.user.id)&&watchlistActive(str(r,sf('Status')),str(r,sf('Decision')))&&((v['Product URL']&&str(r,sf('Product URL'))===v['Product URL'])||r.name.toLowerCase()===v.Product.trim().toLowerCase())&&str(r,sf('Size'))===v.Size&&str(r,sf('Color'))===v.Color);
        if(duplicate)throw new Error('This item is already on the watchlist.');
        const fields:any={Product:v.Product.trim(),Status:'Watchlisted'};
        if(sf('Reason'))fields.Reason='Manual watchlist add; awaiting evaluation';
        for(const n of ['Brand','Category','Color','Size','Product URL','Notes']) if(v[n]&&sf(n))fields[n]=v[n];
        if(v.Price!==''&&sf('Price')){const n=Number(v.Price);if(!Number.isFinite(n)||n<0)throw new Error('Enter a valid price.');fields.Price=n;}
        if(v.Type&&sf('Type')) fields.Type={name:v.Type};
        if(v['Weather mode']&&sf('Weather mode')) fields['Weather mode']={name:v['Weather mode']};
        const id=await scopedCreate(family,shop,fields);
        if(file&&sf('Images')){if(!shop.hasPermissionToUploadAttachmentBlobs(id,sf('Images'))) {setMessage('Item saved; photo upload is not permitted.');return id;} try {await shop.uploadAttachmentBlobsToRecordAsync(id,sf('Images'),[{blob:file,filename:file.name}]);}catch{setMessage('Item saved, but photo upload failed. Add it to the existing item rather than creating a duplicate.');}}
        return id;
    };
    const applyDecision=async(p:any,action:string,reason:string,labels:string[]=[])=>{
        if(!sf('Decision')) throw new Error('Decision field is missing.');
        const patch=itemDecisionPatch(action,p.status,reason||'',today(),p.decision);
        const fields:any={Decision:patch.Decision};
        if(patch.Status){if(!sf('Status')) throw new Error('Status field is missing.');fields.Status=patch.Status;}
        if(sf(F.passReason)) fields['Pass reason']=action==='pass'?reason:patch['Pass reason'];
        if(sf('Rejection reasons'))fields['Rejection reasons']=rejectionCells(labels,action==='pass');else if(action==='pass')throw Error('Rejection reasons field is missing.');
        if(sf(F.decidedOn)) fields['Decided on']=patch['Decided on'];
        await scopedUpdate(family,shop,p.record,fields);
        if(action==='pass'||p.decision==='Passed')await auditRejection(family,shop,p.record,action==='pass'?'Pick passed':'Undo rejection',action==='pass'?labels:p.rejectionReasons,action==='pass'?reason:p.passReason);
    };
    const canUpdate=(p:any)=>shop.hasPermissionToUpdateRecords()&&owns(shop,p.record,family.user.id);
    return <div style={shell} className="pb-12"><div className={CLASS_13} style={{maxWidth:440,gap:14,paddingTop:10}}>
        {message&&<div role="status" style={{background:track,padding:12,borderRadius:12}}>{message}<button style={{...btn,minHeight:30,marginLeft:8}} onClick={()=>setMessage('')}>Dismiss</button></div>}
        {adding?<WatchAdd t={t} onBack={back} onSave={async(v:any,file:File|null)=>{const id=await saveNew(v,file);setAdding(false);setOpenTab('details');setOpenId(id);setMessage(prev=>prev||'Added to watchlist. Outfit suggestions will be built on the next agent watchlist run.');}} typeChoices={sf('Type')?.options?.choices||[{name:'Base'},{name:'Warm'},{name:'Insulation'},{name:'Shoes'}]}/>:
        open?<WatchDetail key={open.record.id} p={open} looks={looksFor(open.record.id)} t={t} initialTab={openTab} onBack={back}
            canDecide={canUpdate(open)&&!!sf('Decision')&&!!sf('Status')} canReason={!!sf(F.passReason)&&!!sf('Rejection reasons')}
            canNote={open.active&&canUpdate(open)&&!!sf('Notes')}
            onDecide={(action:string,reason:string,labels:string[])=>applyDecision(open,action,reason,labels)}
            onSaveNote={async(note:string)=>scopedUpdate(family,shop,open.record,{'Notes':note})}
            onSaveLook={saveLook} canJudge={open.active&&outfits.hasPermissionToUpdateRecords()&&!!of('Rejection reasons')}/>:
        <><CompactFilters {...{dark,groups,values,query,setQuery}} defaults={{status:['Watchlist']}} rows={searched} onChange={setValues} unit="items" active={activeTab!==false} add={canAdd?()=>setAdding(true):undefined} addLabel="Add watchlist item"/>
        <div className="flex flex-col" style={{gap:24}}>{active.map(({p,ls})=><WatchCard key={p.record.id} p={p} looks={ls} t={t}
            canDecide={canUpdate(p)&&!!sf('Decision')&&!!sf('Status')} canReason={!!sf(F.passReason)&&!!sf('Rejection reasons')}
            canNote={p.active&&canUpdate(p)&&!!sf('Notes')}
            onOpen={()=>{setOpenTab('outfits');setOpenId(p.record.id);}}
            onDecide={(action:string,reason:string,labels:string[])=>applyDecision(p,action,reason,labels)}
            onNote={(note:string)=>scopedUpdate(family,shop,p.record,{Notes:note})}
        />)}{!active.length&&<div style={{padding:'50px 12px',textAlign:'center',color:sub}}>No matching shopping items.</div>}</div></>}
    </div></div>;
}
function PhotoFrame({url, alt, surface, snap, shadow, dark, badge}: any) {
    return <div style={{...(snap ? {flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start'} : {}), borderRadius: 24, background: surface, aspectRatio: '1 / 1', position: 'relative', overflow: 'hidden', boxShadow: shadow ? (dark ? '0 16px 32px rgba(0,0,0,0.5)' : '0 1px 2px rgba(0,0,0,0.04), 0 16px 32px -16px rgba(60,40,20,0.24)') : undefined}}>
        <img src={url} alt={alt} draggable={false} style={{width: '100%', height: '100%', objectFit: 'contain'}} />
        {badge && <span role="img" aria-label="AI-generated image" title="AI-generated image" className={CLASS_4} style={{position: 'absolute', top: 12, left: 12, gap: 4, background: COLOR_16, color: COLOR_1, borderRadius: 999, padding: '5px 9px', fontSize: 12, fontWeight: 600, boxShadow: COLOR_17}}><Icon name="sparkles" size={14} />AI</span>}
    </div>;
}
function ImageCarousel({slides, mediaKey}: {slides: any[]; mediaKey: string}) {
    const [index, setIndex] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const n = slides.length;
    useEffect(() => {setIndex(0); if (ref.current) ref.current.scrollLeft = 0;}, [mediaKey]);
    return <div className="relative" aria-label="Images">
        <div ref={ref} onScroll={e => {const el = e.currentTarget; if (n > 1 && el.clientWidth) setIndex(Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth))));}} style={n > 1 ? {display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch'} as any : undefined}>
            {slides.map((node, i) => <div key={node?.key || i} style={n > 1 ? {flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start'} : undefined}>{node}</div>)}
        </div>
        {n > 1 && <div className={CLASS_7} aria-hidden="true" style={{left: 0, right: 0, bottom: 10, gap: 5}}>
            {slides.map((_, i) => <span key={i} style={{width: 6, height: 6, borderRadius: 999, background: index === i ? 'rgba(29,29,31,0.75)' : 'rgba(29,29,31,0.22)'}} />)}
        </div>}
    </div>;
}
function WatchSlides({p, looks, dark}: any) {
    const plan = watchSlidePlan((p.photos || []).length, looks.map((l: any) => (l.aiImages || []).length));
    const surfaceOf = (pieces: Piece[]) => mix((pieces.filter(p => p.slot < 3)[0] || pieces[0] || p.piece)?.accent || '#B8B0A4', SURFACE, 0.1);
    const photo = (url: string, alt: string, key: string, surface: string, badge = false) => <PhotoFrame key={key} url={url} alt={alt} surface={surface} shadow dark={dark} badge={badge} />;
    const arranged = (look: any) => {
        const base = [...look.pieces, ...(look.otherPieces || []).map((x: Piece) => ({...x, slot: 9, unclassified: true}))];
        const pieces = collagePieces(base, look.warmPieces || [], (look.warmPieces || []).length > 0);
        return {pieces: pieces.length ? pieces : [p.piece], merged: pieces.length > base.length};
    };
    const slides = plan.length ? plan.map(s => {
        if (s.kind === 'photo') return photo(p.photos[s.index], p.piece.short || p.record.name, 'photo-' + s.index, surfaceOf([p.piece]));
        const look = looks[s.look];
        const view = arranged(look);
        if (s.kind === 'tryon') return photo(look.aiImages[s.index], s.index === 1 ? 'AI-generated try-on without the warm layer' : 'AI-generated try-on of the complete outfit, all layers', 'try-' + look.record.id + '-' + s.index, surfaceOf(view.pieces), true);
        return <LookCollage key={look.record.id} pieces={view.pieces} aiImages={[]} dark={dark} mediaKey={look.record.id} mergedWarm={view.merged} quiet collageLabel={view.merged ? 'Outfit collage including warm layer' : 'Outfit collage'} />;
    }) : [<LookCollage key={p.record.id} pieces={[p.piece]} aiImages={[]} dark={dark} mediaKey={p.record.id} mergedWarm={false} quiet collageLabel="Product photo" />];
    return <ImageCarousel slides={slides} mediaKey={`${p.record.id}|${plan.map(s => s.kind + s.look + s.index).join(',')}`} />;
}
function PriceTag({price}: {price: {now: string; was: string} | null}) {
    if (!price?.now) return null;
    return <span>{price.now}{price.was ? <> <s style={{textDecoration:'line-through'}}>{price.was}</s></> : null}</span>;
}
function ScenarioCounts({items, ink, sub}: {items: {name: string; count: number}[]; ink: string; sub: string}) {
    const list = items || [];
    if (!list.length) return null;
    return <span role="group" aria-label="Scenario preferences" style={{display:'inline-flex',alignItems:'center',flexWrap:'wrap',columnGap:8,rowGap:0,minWidth:0}}>
        {list.map(s => <span key={s.name} style={{display:'inline-flex',alignItems:'center',gap:2,whiteSpace:'nowrap'}}>
            <span role="img" aria-label={`${s.name} ${s.count}`} title={s.name} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',width:18,height:18,color:ink}}><Glyph name={occIcon(s.name) || 'help'} size={16} /></span>
            <span style={{fontSize:13,fontWeight:600,fontVariantNumeric:'tabular-nums',color:sub}}>{s.count}</span>
        </span>)}
    </span>;
}
function ItemActions({p, t, canDecide, canReason, canNote, onDecide, onNote, showStatus, children}: any) {
    const [mode, setMode] = useState<null | 'pass' | 'note'>(null);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const liked = p.decision === 'Liked', passed = p.decision === 'Passed';
    const itemName = p.piece?.short || p.record?.name || 'This item';
    const sub = t.sub, ink = t.ink, dark = t.dark;
    const red = dark ? COLOR_13 : COLOR_14, blue = dark ? COLOR_12 : COLOR_15;
    const iconBtn = (on: boolean, tint: string) => ({width: 44, height: 44, borderRadius: 999, color: on ? tint : sub, background: 'transparent', transition: 'color 160ms ease'});
    const run = async (fn: () => Promise<any>) => {setBusy(true); setError(''); try {await fn();} catch (e: any) {setError(e?.message || 'Unable to save. Retry after checking the record.');} finally {setBusy(false);}};
    const open = (next: 'pass' | 'note') => {setText(next === 'note' ? (p.notes || '') : (p.passReason || '')); setMode(mode === next ? null : next);};
    const note = itemDecisionNote(p.status, p.decision, p.active);
    return <>
        <div className="relative flex items-center justify-between" style={{marginTop: 0, gap: 6, padding: '0 4px'}}>
            <span className={CLASS_8} style={{gap: 6, minHeight: 44, color: sub, fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, flexWrap: 'wrap'}}>{children}</span>
            <div className="flex shrink-0 items-center" style={{gap: 2}}>
                {canNote && <button type="button" aria-label={p.notes ? 'Edit item note' : 'Add an item note'} title={p.notes ? 'Edit item note' : 'Add an item note'} aria-expanded={mode === 'note'} disabled={busy || mode === 'pass'} onClick={() => open('note')} className={CLASS_2} style={iconBtn(mode === 'note' || !!p.notes, ink)}><Icon name="note" size={19} filled={!!p.notes} /></button>}
                {canDecide && <button type="button" aria-label={passed?'Passed. Edit or undo':'Reject item'} aria-pressed={passed} aria-expanded={mode === 'pass'} disabled={busy || mode === 'note' || !canReason} onClick={() => {if (canReason) open('pass');}} className={CLASS_2} style={iconBtn(mode === 'pass' || passed, red)}><Icon name="down" /></button>}
                {canDecide && <button type="button" aria-label={liked ? 'Considering this item. Tap to undo' : 'Lock as considering'} title={liked ? 'Considering this item. Tap to undo' : 'Lock as considering'} aria-pressed={liked} disabled={busy || !!mode} onClick={() => run(() => onDecide(liked ? 'clear' : 'like', ''))} className={CLASS_2} style={iconBtn(liked, blue)}><Icon name={liked ? 'lock' : 'unlock'} filled={liked} /></button>}
                {showStatus && !canDecide && liked && <span title="Considering this item" aria-label="Locked" className={CLASS_2} style={{width:44,height:44,color:blue}}><Icon name="lock" size={17} filled /></span>}
                {showStatus && !canDecide && passed && <span title="Passed" aria-label="Passed" className={CLASS_2} style={{width:44,height:44,color:red}}><Icon name="down" size={17} /></span>}
            </div>
        </div>
        {mode==='pass'&&<RejectionSheet name={itemName} dark={dark} initial={p.rejectionReasons} note={p.passReason} onCancel={()=>setMode(null)} onSave={(labels:string[],n:string)=>onDecide('pass',n,labels)} onUndo={passed?()=>onDecide('clear','',[]):undefined}/>}
        {mode==='note' && <div className="flex flex-col" style={{marginTop: 4, gap: 8}}>
            <textarea autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Your note on this item" rows={3} aria-label="Item note" className="rounded-2xl" style={{padding: 12, background: dark ? COLOR_18 : COLOR_9, color: ink, border: `1px solid ${dark ? COLOR_19 : COLOR_20}`, outline: 'none', fontSize: 16, fontFamily: UI_FONT}} />
            <div className="flex" style={{gap: 8}}>
                <button type="button" disabled={busy} className="flex-1 rounded-full" style={{height: 44, fontSize: 15, fontWeight: 600, color: dark ? COLOR_1 : COLOR_9, background: ink, opacity: busy ? 0.6 : 1}} onClick={() => run(async () => {await onNote(text); setMode(null);})}>Save note</button>
                <button type="button" className="rounded-full" style={{height: 44, padding: '0 20px', fontSize: 15, fontWeight: 500, background: dark ? COLOR_7 : COLOR_2, color: ink}} onClick={() => setMode(null)}>Cancel</button>
            </div>
        </div>}
        {showStatus && (p.rejectionReasons||[]).length ? <p style={{margin:0,fontSize:13,color:sub}}>{p.rejectionReasons.join(' · ')}</p> : null}
        {showStatus && p.passReason ? <p style={{margin:0,fontSize:13,color:sub,whiteSpace:'pre-wrap'}}>{p.passReason}</p> : null}
        {showStatus && note ? <p style={{margin:0,fontSize:13,color:sub}}>{note}</p> : null}
        {error && <div role="alert" style={{color: COLOR_23, fontSize: 13}}>{error}</div>}
    </>;
}
function WatchCard({p, looks, t, canDecide, canReason, canNote, onOpen, onDecide, onNote}: any) {
    const name = p.piece.short || p.record.name;
    const shown = availableLooks(looks);
    return <article>
        <WatchSlides p={p} looks={shown} dark={t.dark} />
        <button type="button" onClick={onOpen} aria-label={`Open outfits for ${name}`} className="flex w-full text-left" style={{padding: '8px 4px 0', background: 'none', border: 0, color: t.ink, cursor: 'pointer'}}>
            <span className="min-w-0 flex-1" style={{fontSize: 16, fontWeight: 600, lineHeight: '21px', letterSpacing: '-0.01em', overflowWrap: 'anywhere'}}>{name}</span>
        </button>
        <ItemActions {...{p, t, canDecide, canReason, canNote, onDecide, onNote}}>
            {p.price?.now && <PriceTag price={p.price} />}
            {p.price?.now && (p.scenarioCounts || []).length ? <span aria-hidden="true"> · </span> : null}
            <ScenarioCounts items={p.scenarioCounts || []} ink={t.ink} sub={t.sub} />
        </ItemActions>
    </article>;
}
function WatchTile({p,size}:{p:Piece,size:number}) {return <div style={{width:size,height:size,borderRadius:18,overflow:'hidden',flexShrink:0,padding:size>150?20:8,background:SURFACE,display:'flex',alignItems:'stretch'}}><Cut p={p}/></div>;}
function WatchAdd({t,onBack,onSave,typeChoices}:any) {
    const [v,setV]=useState<any>({Product:'','Product URL':'',Brand:'',Category:'',Color:'',Size:'',Price:'',Type:'','Weather mode':'',Notes:''}),[photo,setPhoto]=useState<File|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
    const input={minHeight:44,borderRadius:12,padding:'10px 12px',background:t.track,color:t.ink,border:0,width:'100%'} as any;
    const set=(n:string,value:string)=>setV((prev:any)=>({...prev,[n]:value}));
    return <form className="flex flex-col" style={{gap:12}} onSubmit={async e=>{e.preventDefault();setSaving(true);setError('');try{await onSave(v,photo);}catch(e:any){setError(e.message||'Unable to save');}finally{setSaving(false);}}}>
        <button type="button" style={{textAlign:'left',minHeight:44,color:t.ink}} onClick={onBack}>‹ Watchlist</button><h2 style={{fontSize:24,fontWeight:700}}>Add to watchlist</h2>
        {['Product','Product URL','Brand','Category','Color','Size','Price'].map(n=><label key={n} style={{fontSize:13,color:t.sub}}>{n}{n==='Category'?<select style={input} value={v[n]} onChange={e=>set(n,e.target.value)}><option value="">Choose a category</option>{GARMENT_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select>:<input style={input} required={n==='Product'} type={n==='Product URL'?'url':n==='Price'?'number':'text'} min={n==='Price'?0:undefined} step={n==='Price'?'0.01':undefined} value={v[n]} onChange={e=>set(n,e.target.value)}/>}</label>)}
        <label style={{fontSize:13,color:t.sub}}>Layer<select style={input} value={v.Type} onChange={e=>set('Type',e.target.value)}><option value="">Not sure yet</option>{typeChoices.map((x:any)=><option key={x.name}>{x.name}</option>)}</select></label>
        <label style={{fontSize:13,color:t.sub}}>Weather<select style={input} value={v['Weather mode']} onChange={e=>set('Weather mode',e.target.value)}><option value="">Not sure yet</option>{['All','Hot','Cold'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label style={{fontSize:13,color:t.sub}}>Your notes<textarea rows={3} style={input} value={v.Notes} onChange={e=>set('Notes',e.target.value)} placeholder="What you like or how you want to wear it"/></label>
        <label style={{fontSize:13,color:t.sub}}>Product photo<input type="file" accept="image/*" onChange={e=>setPhoto(e.target.files?.[0]||null)} style={input}/></label>
        {error&&<div role="alert" style={{color:COLOR_23}}>{error}</div>}<button disabled={saving} type="submit" style={{...input,background:t.ink,color:t.pageBg,fontWeight:650}}>{saving?'Saving…':'Add item'}</button>
    </form>;
}
function WatchDetail({p,looks,t,initialTab,onBack,canDecide,canReason,canNote,onDecide,onSaveNote,onSaveLook,canJudge}:any) {
    const counts=watchlistCounts(looks),v=watchlistVerdict(p,counts);
    const [tab,setTab]=useState(initialTab==='outfits'?'outfits':'details'),[error,setError]=useState(''),[values,setValues]=useState<any>({}),[query,setQuery]=useState('');
    const groups=[{key:'judgment',label:'Outfit approval',options:[option('Locked','lock','Accepted'),option('Rejected','close'),option('Pending','clock')],match:(o:any,k:string)=>o.judgment===k}];
    const searched=looks.filter((o:any)=>matchesSearch([o.num,'#'+o.num,o.note,...o.pieces.map((x:Piece)=>x.short||x.name),...o.warmPieces.map((x:Piece)=>x.short||x.name),...o.insulPieces.map((x:Piece)=>x.short||x.name),...(o.otherPieces||[]).map((x:Piece)=>x.short||x.name)].join(' '),query));
    const shown=filtered(searched,groups,values);
    const saveOutfit=async(o:any,judgment:string,note:string,labels?:string[])=>{setError('');try{await onSaveLook(o,judgment,note,labels);}catch(e:any){const message=e?.message||'Unable to save feedback.';setError(message);throw e instanceof Error?e:Error(message);}};
    const tabBtn=(k:string,label:string)=><button role="tab" id={'shop-tab-'+k} aria-selected={tab===k} aria-controls={'shop-panel-'+k} onClick={()=>setTab(k)} style={{flex:1,minHeight:44,border:0,borderRadius:10,fontWeight:650,background:tab===k?(t.dark?COLOR_18:COLOR_9):'transparent',color:t.ink}}>{label}</button>;
    return <>
        <button onClick={onBack} style={{textAlign:'left',minHeight:44,color:t.ink}}>‹ Watchlist</button>
        <div className="flex items-center" style={{gap:8,minWidth:0}}>
            <div className="min-w-0 flex-1" style={{fontSize:20,fontWeight:700,lineHeight:1.25}}>{p.piece.short||p.record.name}</div>
            <ScenarioCounts items={p.scenarioCounts||[]} ink={t.ink} sub={t.sub}/>
        </div>
        <div role="tablist" aria-label="Shopping item" className="flex" style={{gap:6,padding:4,borderRadius:14,background:t.track}}>{tabBtn('details','Details')}{tabBtn('outfits',`Outfits ${looks.length}`)}</div>
        {error&&<div role="alert" style={{padding:10,borderRadius:10,color:COLOR_23,background:t.track}}>{error}</div>}
        {tab==='details'?<div role="tabpanel" id="shop-panel-details" aria-labelledby="shop-tab-details" className="flex flex-col" style={{gap:14}}>
            <ItemActions {...{p,t,canDecide,canReason,canNote,onDecide,onNote:onSaveNote}} showStatus/>
            <div className="flex flex-col items-center" style={{gap:10}}><WatchTile p={p.piece} size={240}/><h2 style={{fontSize:24,lineHeight:1.2,fontWeight:700,textAlign:'center'}}>{p.record.name}</h2><div style={{color:t.sub,textAlign:'center'}}>{[p.brand,p.color,p.size,p.category].filter(Boolean).join(' · ')}{[p.brand,p.color,p.size,p.category].some(Boolean)&&p.price?.now?' · ':''}{p.price?.now&&<PriceTag price={p.price}/>}</div>{p.url&&<a href={p.url} target="_blank" rel="noopener noreferrer" style={{color:'#3B82F6',fontWeight:600}}>View product</a>}</div>
            <div style={{border:'1px solid '+t.track,borderRadius:16,padding:14,display:'flex',flexDirection:'column',gap:6}}><span style={{fontSize:13,color:t.sub,fontWeight:600}}>Recommendation</span>{v.label&&<strong style={{fontSize:22,color:v.label==='Buy'?COLOR_22:t.ink}}>{v.label}</strong>}<p style={{fontSize:14,lineHeight:'20px',color:t.sub,margin:0,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{v.explanation||'Wardrobe value has not been summarized yet.'}</p></div>
            <div style={{background:t.track,borderRadius:16,padding:14}}><strong>Your notes</strong><p style={{fontSize:14,color:t.sub,whiteSpace:'pre-wrap',margin:'8px 0 0'}}>{p.notes||'No notes yet'}</p></div>
        </div>:<div role="tabpanel" id="shop-panel-outfits" aria-labelledby="shop-tab-outfits" className="flex flex-col" style={{gap:14}}>
            {counts.conditional>0&&<div style={{fontSize:13,color:t.sub}}>{counts.conditional===1?'1 accepted look still needs another watchlist item':`${counts.conditional} accepted looks still need other watchlist items`}</div>}
            <CompactFilters dark={t.dark} rows={searched} {...{groups,values,query,setQuery}} onChange={setValues} unit="looks"/>
            <div style={{display:'flex',flexDirection:'column',gap:24}}>{shown.map((o:any)=>{
                const pieces=[...o.pieces,...(o.otherPieces||[]).map((piece:Piece)=>({...piece,slot:9}))];
                const editable=!!(canJudge&&!o.retired&&o.pickIds.length);
                return <OutfitCard key={o.record.id} o={{...o,pieces,isLocked:o.judgment==='Locked'}} dark={t.dark} ink={t.ink} sub={t.sub} canEdit={editable} hasLock hasNote onReject={(why:string,labels:string[])=>saveOutfit(o,'Rejected',why,labels)} onUndoReject={o.judgment==='Rejected'?()=>saveOutfit(o,'Pending',o.note):undefined} onSaveNote={(text:string)=>saveOutfit(o,o.judgment,text)} onLock={()=>saveOutfit(o,o.judgment==='Locked'?'Pending':'Locked',o.note)} layers={{warm:(o.warmPieces||[]).length>0,insul:(o.insulPieces||[]).length>0}}/>;
            })}</div>
            {!shown.length&&<p style={{textAlign:'center',color:t.sub,padding:18}}>No matching outfit suggestions.</p>}
        </div>}
    </>;
}

// ---------- Add to wardrobe ----------

const AF = {
    item: 'Item',
    brand: 'Brand',
    category: 'Category',
    color: 'Color',
    photos: 'Photos',
    size: 'Size',
    date: 'Purchase Date',
    url: 'Product URL',
    type: 'Layer',
    mode: 'Weather mode',
    scenarios: 'Scenario preference',
    notes: 'Notes',
    status: 'Status',
    short: 'Short name',
};
const TYPE_ICON: Record<string, string> = {Base: '👕', Warm: '🧶', Insulation: '🧥', Shoes: '👟'};
const MODE_ICON: Record<string, string> = {All: '🌗', Hot: '☀️', Cold: '❄️'};

const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());
function typeWord(cat: string) {
    return ({Shirts:'Shirt',Sweaters:'Sweater',Pants:'Pants',Shorts:'Shorts',Outerwear:'Outerwear','One-pieces':'One-piece',Sets:'Set',Shoes:'Shoes',Accessories:'Accessory'} as Record<string,string>)[canonicalCategory(cat)]||'';
}
const choices = (f: any): string[] =>
    f && (f.config.type === FieldType.SINGLE_SELECT || f.config.type === FieldType.MULTIPLE_SELECTS) ? f.config.options.choices.map((c: any) => c.name) : [];

function ItemForm({table, record, onClose, embedded}: any) {
    const family=useContext(FamilyContext);
    const records = useScopedRecords(table);
    const {colorScheme} = useColorScheme();
    const dark = colorScheme === 'dark';
    const fld = (id: string) => fieldIn(table, id);
    const fileRef = useRef<HTMLInputElement>(null);

    const blank = () => ({
        item: '',
        brand: '',
        category: '',
        color: '',
        size: '',
        date: today(),
        url: '',
        type: 'Base',
        mode: 'All',
        scenarios: [] as string[],
        notes: '',
        status: 'Kept',
        short: '',
    });
    const rv = (id: string) => (record && fld(id) ? record.getCellValueAsString(fld(id)).trim() : '');
    const fromRecord = () => ({
        item: rv(AF.item),
        brand: rv(AF.brand),
        category: rv(AF.category),
        color: rv(AF.color),
        size: rv(AF.size),
        date: rv(AF.date),
        url: rv(AF.url),
        type: rv(AF.type) || 'Base',
        mode: rv(AF.mode) || 'All',
        scenarios: fld(AF.scenarios) ? ((record.getCellValue(fld(AF.scenarios)) || []) as any[]).map(c => c.name) : [],
        notes: rv(AF.notes),
        status: rv(AF.status) || 'Kept',
        short: rv(AF.short),
    });
    const [initial] = useState(() => (record ? fromRecord() : blank()));
    const [v, setV] = useState(initial);
    const [removed, setRemoved] = useState<string[]>([]);
    const [slide, setSlide] = useState(0);
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [more, setMore] = useState(false);
    const [saving, setSaving] = useState(false);
    const [done, setDone] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sheet, setSheet] = useState(false);
    const [statusBase, setStatusBase] = useState(initial.status);

    const catField = fld(AF.category);
    const terms = family.records.Terms || [];
    const taxonomy = (facet:string) => terms.filter((r:any)=>r.getCellValueAsString('Facet')===facet && !r.getCellValue('Retired')).map((r:any)=>r.getCellValueAsString('Term'));
    const catOptions = GARMENT_CATEGORIES;

    const autoShort = [v.brand.trim(), v.color.trim() ? titleCase(v.color.trim()) : '', typeWord(v.category)].filter(Boolean).join(' ');
    const set = (k: string, val: any) => setV(o => ({...o, [k]: val}));

    const pickFile = (f: File | null) => {
        setFile(f);
        if (preview) URL.revokeObjectURL(preview);
        setPreview(f ? URL.createObjectURL(f) : null);
    };

    const cell = (id: string, val: any) => {
        const f = fld(id);
        if (!f || val === '' || val == null || (Array.isArray(val) && !val.length)) return undefined;
        const t = f.config.type;
        if (t === FieldType.SINGLE_SELECT) return choices(f).includes(val) ? {name: val} : undefined;
        if (t === FieldType.MULTIPLE_SELECTS) return (val as string[]).filter(x => choices(f).includes(x)).map(name => ({name}));
        if (t === FieldType.NUMBER || t === FieldType.CURRENCY) return Number(val) || undefined;
        return val;
    };

    const short = record ? v.short : autoShort;
    const existing: any[] = record && fld(AF.photos) ? record.getCellValue(fld(AF.photos)) || [] : [];
    const kept = existing.filter(a => !removed.includes(a.id));
    const slides = kept.map(a => ({id: a.id, url: a.thumbnails?.large?.url || a.url})).concat(preview ? [{id: '__new__', url: preview}] : []);
    const removeSlide = (id: string) => {
        if (id === '__new__') pickFile(null);
        else setRemoved(r => [...r, id]);
        setSlide(0);
    };

    const canCreate = record ? owns(table,record,family.user.id) && table.hasPermissionToUpdateRecords([record]) : table.hasPermissionToCreateRecords();
    const ready = v.item.trim().length > 0 && (record ? (!v.category || !!canonicalCategory(v.category)) : !!canonicalCategory(v.category)) && !saving;
    const storedStatus = record && fld(AF.status) ? record.getCellValueAsString(fld(AF.status)).trim() : '';
    const acquisition = record && fld('Acquisition status') ? record.getCellValueAsString(fld('Acquisition status')).trim() : '';
    const orderedPiece = storedStatus === 'Unconfirmed' && acquisition === 'Ordered';
    const keptPiece = !storedStatus || storedStatus === 'Kept' || storedStatus === OUT_OF_STYLE;
    const canStyle = !!record && keptPiece && !orderedPiece && !!fld('Reject') && !!fld('Reject reason') && !!fld('Rejection reasons') && !!fld(AF.status) && owns(table, record, family.user.id) && table.hasPermissionToUpdateRecords();
    const styleLabels = record ? readRejections(record, fld('Rejection reasons')) : [];
    const styleNote = record && fld('Reject reason') ? record.getCellValue(fld('Reject reason')) || '' : '';
    const styleRejected = !!(record && fld('Reject') && record.getCellValue(fld('Reject')));
    const commitStyle = async (undo: boolean, labels: string[], note: string) => {
        const stored = statusBase || storedStatus || 'Kept';
        const patch = stylePiecePatch(undo ? 'restore' : 'out', stored, note);
        if (patch.Status === OUT_OF_STYLE && !choices(fld(AF.status)).includes(OUT_OF_STYLE)) throw new Error('Add Out of style to the Status field first.');
        await scopedUpdate(family, table, record, {...patch, 'Rejection reasons': rejectionCells(undo ? [] : labels, !undo)});
        await auditRejection(family, table, record, undo ? 'Undo rejection' : 'Out of style', undo ? styleLabels : labels, undo ? styleNote : note);
        const nextStatus = patch.Status || (undo ? statusBase || 'Kept' : OUT_OF_STYLE);
        setStatusBase(nextStatus);
        set('status', nextStatus);
    };
    const onStatus = (x: string) => {
        if (x === OUT_OF_STYLE) {
            if (orderedPiece || !keptPiece) { setError('Only a kept piece can be marked out of style.'); return; }
            if (canStyle) { setError(null); setSheet(true); return; }
        }
        if (x === 'Kept' && (v.status === OUT_OF_STYLE || storedStatus === OUT_OF_STYLE) && canStyle) {
            setError(null);
            commitStyle(true, styleLabels, styleNote).catch((e: any) => setError(e?.message || 'Unable to save rejection.'));
            return;
        }
        setError(null);
        set('status', x);
    };

    const saveEdit = async () => {
        setSaving(true);
        setError(null);
        try {
            const pairs: [string, string, any][] = [
                ['item', AF.item, v.item.trim()],
                ['brand', AF.brand, v.brand.trim()],
                ['category', AF.category, v.category.trim()],
                ['color', AF.color, v.color.trim()],
                ['size', AF.size, v.size.trim()],
                ['date', AF.date, v.date],
                ['url', AF.url, v.url.trim()],
                ['type', AF.type, v.type],
                ['mode', AF.mode, v.mode],
                ['scenarios', AF.scenarios, v.scenarios],
                ['notes', AF.notes, v.notes.trim()],
                ['status', AF.status, v.status],
                ['short', AF.short, v.short.trim()],
            ];
            const fields: any = {};
            for (const [key, id, val] of pairs) {
                const f = fld(id);
                if (!f) continue;
                const norm = (x: any) => (Array.isArray(x) ? JSON.stringify(x) : String(x ?? '').trim());
                if (norm(val) === norm(key === 'status' ? statusBase : (initial as any)[key])) continue;
                const c = cell(id, val);
                fields[id] = c !== undefined ? c : f.config.type === FieldType.MULTIPLE_SELECTS ? [] : null;
            }
            if (record && fld('Reject') && fld('Rejection reasons') && statusBase === OUT_OF_STYLE && v.status !== OUT_OF_STYLE) {
                fields.Reject = false;
                fields['Rejection reasons'] = [];
            }
            if (removed.length && fld(AF.photos)) {
                fields[AF.photos] = kept.map(a => ({id: a.id, url: a.url, filename: a.filename}));
            }
            if (Object.keys(fields).length) await scopedUpdate(family, table, record, fields);
            let photoNote = '';
            if (file && fld(AF.photos)) {
                if (latestFamily(family) && table.hasPermissionToUploadAttachmentBlobs(record, AF.photos)) {
                    await table.uploadAttachmentBlobsToRecordAsync(record, AF.photos, [{blob: file, filename: file.name}]);
                } else {
                    photoNote = ' The photo could not be added here.';
                }
            }
            onClose && onClose(`Saved ${v.short.trim() || v.item.trim()}.${photoNote}`);
        } catch (e: any) {
            setError(e?.message || 'Something went wrong.');
        } finally {
            setSaving(false);
        }
    };

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            const pairs: [string, any][] = [
                [AF.item, v.item.trim()],
                [AF.brand, v.brand.trim()],
                [AF.category, v.category.trim()],
                [AF.color, v.color.trim()],
                [AF.size, v.size.trim()],
                [AF.date, v.date],
                [AF.url, v.url.trim()],
                [AF.type, v.type],
                [AF.mode, v.mode],
                [AF.scenarios, v.scenarios],
                [AF.notes, v.notes.trim()],
                [AF.status, 'Kept'],
                [AF.short, short.trim()],
            ];
            const fields: any = {};
            for (const [id, val] of pairs) {
                const c = cell(id, val);
                if (c !== undefined) fields[id] = c;
            }
            const id = await scopedCreate(family, table, fields);
            let photoNote = '';
            if (file && fld(AF.photos)) {
                if (latestFamily(family) && table.hasPermissionToUploadAttachmentBlobs(id, AF.photos)) {
                    await table.uploadAttachmentBlobsToRecordAsync(id, AF.photos, [{blob: file, filename: file.name}]);
                } else {
                    photoNote = ' The photo could not be added here.';
                }
            }
            if (onClose) {
                onClose(`${short.trim() || v.item.trim()} is in your wardrobe.${photoNote}`);
                return;
            }
            setDone(`${v.item.trim()} is in your wardrobe.${photoNote}`);
            setV(blank());
            pickFile(null);
            setMore(false);
        } catch (e: any) {
            setError(e?.message || 'Something went wrong.');
        } finally {
            setSaving(false);
        }
    };

    const pageBg = dark ? COLOR_3 : COLOR_4;
    const ink = dark ? COLOR_0 : COLOR_1;
    const sub = dark ? COLOR_5 : COLOR_6;
    const track = dark ? COLOR_7 : COLOR_2;
    const pill = dark ? COLOR_8 : COLOR_9;
    const card = dark ? COLOR_18 : COLOR_9;
    const line = dark ? COLOR_19 : COLOR_20;
    const t = {dark, ink, sub, track, pill, card, line};

    const input = {
        width: '100%',
        height: 48,
        padding: '0 14px',
        borderRadius: 14,
        background: card,
        color: ink,
        border: `1px solid ${line}`,
        outline: 'none',
        fontSize: 16,
        fontFamily: UI_FONT,
    } as any;

    const typeChoices = choices(fld(AF.type)).length ? choices(fld(AF.type)) : ['Base', 'Warm', 'Insulation', 'Shoes'];
    const modeChoices = choices(fld(AF.mode)).length ? choices(fld(AF.mode)) : ['All', 'Hot', 'Cold'];
    const scChoices = choices(fld(AF.scenarios)).filter(v=>taxonomy('Occasion').includes(v) || (record && (initial.scenarios||[]).includes(v)));

    const textOrChips = (key: string, id: string, label: string, placeholder: string) => {
        const f = fld(id);
        if (!f) return null;
        const ch = choices(f);
        return (
            <Row label={label} t={t}>
                {ch.length ? (
                    <Chips items={ch.map(c => ({key: c, label: c}))} value={(v as any)[key]} onChange={(x: string) => set(key, (v as any)[key] === x ? '' : x)} t={t} />
                ) : (
                    <input value={(v as any)[key]} onChange={e => set(key, e.target.value)} placeholder={placeholder} style={input} />
                )}
            </Row>
        );
    };

    if (!canCreate) {
        return <div className="p-4 text-sm">{record ? "This page can't edit your wardrobe." : "This page can't add records for you."}</div>;
    }

    const selectValue = canonicalCategory(v.category);

    return (
        <div style={{minHeight: '100vh', background: pageBg, color: ink, fontFamily: UI_FONT, fontSize: 15, WebkitFontSmoothing: 'antialiased'}} className="pb-48">
            {onClose && !embedded && (
                <div className="sticky top-0 px-4 pb-2 pt-2" style={{zIndex: 20, background: dark ? COLOR_10 : COLOR_11, backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)'}}>
                    <div className="mx-auto flex items-center justify-between" style={{maxWidth: 440}}>
                        <button onClick={() => onClose(null)} className={CLASS_4} style={{height: 40, gap: 2, color: dark ? COLOR_12 : COLOR_15, fontSize: 16, fontWeight: 500, background: 'transparent', border: 'none', cursor: 'pointer', marginLeft: -6}}>
                            <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="m15 18-6-6 6-6" />
                            </svg>
                            Wardrobe
                        </button>
                        <span style={{fontSize: 15, fontWeight: 600}}>{record ? 'Edit piece' : 'New piece'}</span>
                        <span style={{width: 92}} />
                    </div>
                </div>
            )}
            <div className="mx-auto flex flex-col px-4 pt-4" style={{maxWidth: 440, gap: 20}}>
                <OwnerLine record={record} table={table}/>
                {done && (
                    <div className="flex items-center justify-between rounded-2xl" style={{padding: '12px 16px', background: dark ? 'rgba(48,209,88,0.16)' : '#E8F6EC', gap: 12}}>
                        <span style={{fontSize: 15, fontWeight: 500}}>{done}</span>
                        <button onClick={() => setDone(null)} aria-label="Dismiss" style={{color: sub, fontSize: 20, lineHeight: 1, background: 'transparent', border: 'none', cursor: 'pointer', minWidth: 32, minHeight: 32}}>
                            ×
                        </button>
                    </div>
                )}

                <input ref={fileRef} type="file" accept="image/*" style={{display: 'none'}} onChange={e => pickFile((e.target.files && e.target.files[0]) || null)} />
                {record && slides.length > 0 ? (
                    <div className="flex flex-col" style={{gap: 8}}>
                        <div className="relative">
                            <Carousel slides={slides} radius={28} pad={20} bg={SURFACE} index={slide} onIndex={setSlide} t={t} />
                            <div className="absolute flex justify-center" style={{left: 0, right: 0, bottom: 28, gap: 8}}>
                                <button onClick={() => fileRef.current && fileRef.current.click()} className="rounded-full" style={{padding: '8px 14px', background: COLOR_16, color: COLOR_1, fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer', boxShadow: COLOR_17}}>
                                    {preview ? 'Change new photo' : 'Add photo'}
                                </button>
                                {slides[slide] && (
                                    <button onClick={() => removeSlide(slides[slide].id)} className="rounded-full" style={{padding: '8px 14px', background: COLOR_16, color: COLOR_14, fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer', boxShadow: COLOR_17}}>
                                        Remove
                                    </button>
                                )}
                            </div>
                        </div>
                        <span style={{fontSize: 12, color: sub, paddingLeft: 4}}>The first photo is the one used in outfit collages.</span>
                    </div>
                ) : (
                <button
                    onClick={() => fileRef.current && fileRef.current.click()}
                    className="relative flex flex-col items-center justify-center overflow-hidden"
                    style={{
                        width: '100%',
                        aspectRatio: '1 / 1',
                        borderRadius: 28,
                        background: preview ? '#F3F0EB' : track,
                        border: preview ? 'none' : `1.5px dashed ${dark ? COLOR_21 : 'rgba(0,0,0,0.16)'}`,
                        cursor: 'pointer',
                        color: sub,
                    }}
                    aria-label={preview ? 'Change photo' : 'Add a photo'}
                >
                    {preview ? (
                        <>
                            <img src={preview} alt="" style={{width: '100%', height: '100%', objectFit: 'contain'}} />
                            <span className="absolute rounded-full" style={{bottom: 16, padding: '8px 14px', background: 'rgba(255,255,255,0.9)', color: COLOR_1, fontSize: 14, fontWeight: 600}}>
                                Change photo
                            </span>
                        </>
                    ) : (
                        <>
                            <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                                <circle cx="12" cy="13" r="3" />
                            </svg>
                            <span style={{marginTop: 10, fontSize: 16, fontWeight: 600, color: ink}}>Add a photo</span>
                            <span style={{marginTop: 2, fontSize: 13}}>Flat lay or product shot works best</span>
                        </>
                    )}
                </button>
                )}

                <Row label="What is it?" t={t}>
                    <input value={v.item} onChange={e => set('item', e.target.value)} placeholder="e.g. Navy merino crew sweater" style={input} />
                </Row>

                <Row label="Layer" t={t}>
                    <Chips items={typeChoices.map(c => ({key: c, label: c, icon: TYPE_ICON[c]}))} value={v.type} onChange={(x: string) => set('type', x)} t={t} even />
                </Row>

                {catField && (
                    <Row label="Kind" t={t}>
                        <div className="relative">
                            <select
                                aria-label="Kind"
                                value={selectValue}
                                onChange={e => set('category', e.target.value)}
                                style={{...input, appearance: 'none', WebkitAppearance: 'none', paddingRight: 40, color: selectValue ? ink : sub, cursor: 'pointer'}}
                            >
                                <option value="">Choose a kind</option>
                                {catOptions.map(c => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={sub} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                                style={{position: 'absolute', right: 14, top: 15, pointerEvents: 'none'}} aria-hidden="true">
                                <path d="m6 9 6 6 6-6" />
                            </svg>
                        </div>
                    </Row>
                )}

                <Row label="Weather" t={t}>
                    <Chips items={modeChoices.map(c => ({key: c, label: c, icon: MODE_ICON[c]}))} value={v.mode} onChange={(x: string) => set('mode', x)} t={t} even />
                </Row>

                {scChoices.length > 0 && (
                    <Row label="Only for" hint="Leave empty for any scenario" t={t}>
                        <Chips
                            items={scChoices.map(c => ({key: c, label: c, icon: occIcon(c) || undefined}))}
                            value={v.scenarios}
                            multi
                            onChange={(x: string) => set('scenarios', v.scenarios.includes(x) ? v.scenarios.filter(s => s !== x) : [...v.scenarios, x])}
                            t={t}
                        />
                    </Row>
                )}

                {textOrChips('brand', AF.brand, 'Brand', 'e.g. lululemon')}
                {textOrChips('color', AF.color, 'Color', 'e.g. Navy')}

                {record && fld(AF.short) && (
                    <Row label="Short name" hint="Shown under each look" t={t}>
                        <input value={v.short} onChange={e => set('short', e.target.value)} placeholder={autoShort || 'e.g. Vuori Navy Tee'} style={input} />
                    </Row>
                )}

                {record && choices(fld(AF.status)).length > 0 && (
                    <Row label="Status" hint="Kept stays in the wardrobe. Out of style stays under that filter." t={t}>
                        <Chips items={choices(fld(AF.status)).map(c => ({key: c, label: c}))} value={v.status} onChange={onStatus} t={t} />
                    </Row>
                )}

                <button
                    onClick={() => setMore(m => !m)}
                    aria-expanded={more}
                    className={CLASS_0}
                    style={{minHeight: 44, color: ink, background: 'transparent', border: 'none', cursor: 'pointer', padding: 0}}
                >
                    <span style={{fontSize: 15, fontWeight: 600}}>More details</span>
                    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={sub} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                        style={{transform: more ? 'none' : 'rotate(-90deg)', transition: 'transform 160ms ease'}} aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                    </svg>
                </button>
                {more && (
                    <div className="flex flex-col" style={{gap: 20, marginTop: -8}}>
                        {textOrChips('size', AF.size, 'Size', 'e.g. M or 32x30')}
                        {fld(AF.date) && (
                            <Row label="Bought on" t={t}>
                                <input type="date" value={v.date} onChange={e => set('date', e.target.value)} style={input} />
                            </Row>
                        )}
                        {fld(AF.url) && (
                            <Row label="Product link" t={t}>
                                <input type="url" value={v.url} onChange={e => set('url', e.target.value)} placeholder="https://" style={input} />
                            </Row>
                        )}
                        {fld(AF.notes) && (
                            <Row label="Notes" t={t}>
                                <textarea value={v.notes} onChange={e => set('notes', e.target.value)} rows={3} placeholder="Fit, fabric, anything to remember" style={{...input, height: 'auto', padding: 12}} />
                            </Row>
                        )}
                    </div>
                )}
                {error && <div style={{color: dark ? COLOR_13 : COLOR_14, fontSize: 14}}>{error}</div>}
            </div>

            <div className="fixed left-0 right-0 px-4" style={{bottom: TAB_H, paddingTop: 12, paddingBottom: 12, zIndex: 30, background: dark ? 'rgba(17,17,19,0.9)' : 'rgba(250,250,248,0.9)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)'}}>
                <button
                    disabled={!ready}
                    onClick={record ? saveEdit : save}
                    className="mx-auto block w-full"
                    style={{
                        maxWidth: 440,
                        height: 52,
                        borderRadius: 999,
                        background: ink,
                        color: dark ? COLOR_1 : COLOR_9,
                        fontSize: 17,
                        fontWeight: 600,
                        border: 'none',
                        cursor: ready ? 'pointer' : 'default',
                        opacity: ready ? 1 : 0.35,
                    }}
                >
                    {record ? (saving ? 'Saving…' : 'Save changes') : saving ? 'Adding…' : 'Add to wardrobe'}
                </button>
            </div>
            {sheet && canStyle && <RejectionSheet name={v.short.trim() || v.item.trim() || record.name} dark={dark} initial={styleLabels} note={styleNote} onCancel={() => setSheet(false)} onSave={(labels: string[], n: string) => commitStyle(false, labels, n)} onUndo={storedStatus === OUT_OF_STYLE || v.status === OUT_OF_STYLE || styleRejected ? () => commitStyle(true, styleLabels, styleNote) : undefined} />}
        </div>
    );
}

function Row({label, hint, t, children}: any) {
    return (
        <div className="flex flex-col" style={{gap: 8}}>
            <div className={CLASS_14}>
                <span style={{fontSize: 13, fontWeight: 600, color: t.sub, letterSpacing: '0.01em'}}>{label}</span>
                {hint && <span style={{fontSize: 12, color: t.sub}}>{hint}</span>}
            </div>
            {children}
        </div>
    );
}

function Chips({items, value, onChange, multi, even, t}: any) {
    return (
        <div role={multi ? 'group' : 'radiogroup'} className={even ? 'flex rounded-2xl' : 'flex flex-wrap'} style={even ? {background: t.track, padding: 4, gap: 2} : {gap: 8}}>
            {items.map((it: any) => {
                const on = multi ? value.includes(it.key) : value === it.key;
                return (
                    <button
                        key={it.key}
                        role={multi ? 'checkbox' : 'radio'}
                        aria-checked={on}
                        onClick={() => onChange(it.key)}
                        className={even ? 'flex flex-1 items-center justify-center rounded-xl' : 'flex items-center rounded-full'}
                        style={{
                            height: even ? 40 : 36,
                            padding: even ? 0 : '0 14px',
                            gap: 6,
                            fontSize: 14,
                            fontWeight: on ? 600 : 500,
                            color: even ? t.ink : on ? (t.dark ? COLOR_1 : COLOR_9) : t.ink,
                            background: even ? (on ? t.pill : 'transparent') : on ? t.ink : t.track,
                            boxShadow: even && on ? (t.dark ? '0 1px 2px rgba(0,0,0,0.5)' : '0 1px 3px rgba(0,0,0,0.10)') : 'none',
                            border: 'none',
                            cursor: 'pointer',
                            minWidth: 0,
                        }}
                    >
                        {it.icon && <span style={{fontSize: 15, lineHeight: 1}}>{it.icon}</span>}
                        <span className="truncate">{it.label}</span>
                    </button>
                );
            })}
        </div>
    );
}

// ---------- Wardrobe ----------

function Carousel({slides, radius, pad, bg, index, onIndex, t}: any) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (el && index === 0 && el.scrollLeft !== 0) el.scrollLeft = 0;
    }, [slides.length]);
    const onScroll = () => {
        const el = ref.current;
        if (!el || !el.clientWidth) return;
        const i = Math.round(el.scrollLeft / el.clientWidth);
        if (i !== index) onIndex(i);
    };
    return (
        <div className="relative overflow-hidden" style={{borderRadius: radius, background: bg, aspectRatio: '1 / 1'}}>
            <div
                ref={ref}
                onScroll={onScroll}
                className="wd-car flex h-full w-full"
                style={{overflowX: slides.length > 1 ? 'auto' : 'hidden', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch'} as any}
            >
                {slides.map((x: any) => (
                    <div key={x.id} className="flex h-full shrink-0 items-center justify-center" style={{width: '100%', scrollSnapAlign: 'center', padding: pad}}>
                        <img src={x.url} alt="" loading="lazy" draggable={false} style={{maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', mixBlendMode: 'multiply'}} />
                    </div>
                ))}
            </div>
            {slides.length > 1 && (
                <div className={CLASS_7} style={{left: 0, right: 0, bottom: 8, gap: 5}}>
                    {slides.map((x: any, i: number) => (
                        <span key={x.id} style={{width: 6, height: 6, borderRadius: 999, background: i === index ? 'rgba(29,29,31,0.75)' : 'rgba(29,29,31,0.2)'}} />
                    ))}
                </div>
            )}
        </div>
    );
}

const LAYER_ORDER = ['Base', 'Warm', 'Insulation', 'Shoes'];

function PieceCard({p, onOpen, t, occTerms}: any) {
    const [i, setI] = useState(0);
    return (
        <article>
            <div onClick={onOpen} style={{cursor: 'pointer'}} role="button" aria-label={`View ${p.title}`}>
                {p.slides.length ? (
                    <Carousel slides={p.slides} radius={20} pad={12} bg={SURFACE} index={i} onIndex={setI} t={t} />
                ) : (
                    <div className={CLASS_9} style={{borderRadius: 20, aspectRatio: '1 / 1', border: `1.5px dashed ${t.dark ? COLOR_21 : 'rgba(0,0,0,0.16)'}`, color: t.sub, fontSize: 13, padding: 12}}>
                        No photo yet
                    </div>
                )}
            </div>
            <button onClick={onOpen} className="flex w-full flex-col text-left" style={{padding: '8px 2px 0', background: 'transparent', border: 'none', cursor: 'pointer', color: t.ink, gap: 2}}>
                <span style={{display:'flex',alignItems:'baseline',gap:5,width:'100%',minWidth:0}}>
                    <span style={{flex:1,minWidth:0,fontSize:14,fontWeight:600,lineHeight:'19px',letterSpacing:'-0.01em',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'} as any}>{p.title}</span>
                    {p.kind && <span style={{fontSize:10,fontWeight:400,color:t.sub,flexShrink:0,textAlign:'right'}}>{p.kind}</span>}
                </span>
                <span style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'4px 8px',width:'100%',minHeight:24}}>
                    <span role="group" aria-label="Scenario preferences" style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:7,flex:'1 1 auto'}}>
                        {p.occasions.length ? p.occasions.map(n=><span key={n} role="img" aria-label={n} title={n} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:18,height:22,color:t.ink}}><Glyph name={occTerms?.icons?.[n]||occIcon(n)||'help'} size={18}/></span>) : <span style={{fontSize:11,color:t.sub}}>No scenarios</span>}
                    </span>
                    <span style={{color:t.ink,fontSize:12,fontWeight:600,whiteSpace:'nowrap'}}>{p.count} {p.count === 1 ? 'outfit' : 'outfits'}</span>
                </span>
                {p.ordered && <span style={{fontSize:11,color:t.sub,textAlign:'left'}}>Ordered</span>}
            </button>
        </article>
    );
}

function PieceDetail({table, record, piece, looks, occTerms, onClose, t}: any) {
    const [tab, setTab] = useState('Outfits');
    const [values,setValues]=useState<any>({}),[query,setQuery]=useState('');
    const {dark, ink, sub, track} = t;
    const groups: Record<string, any[]> = {};
    for (const look of looks) (groups[look.sc[0] || 'No occasion'] ||= []).push(look);
    const order = [...(occTerms?.active || []), ...Object.keys(groups)].filter((k, i, a) => a.indexOf(k) === i && groups[k]?.length);
    const facets=[{key:'occasion',label:'Occasion',options:order.map(k=>option(k,occTerms?.icons?.[k]||occIcon(k)||'help')),match:(o:any,k:string)=>(o.sc[0]||'No occasion')===k}];
    const searched=looks.filter(o=>matchesSearch([o.name,o.num,'#'+o.num,o.note,...o.pieces.map(p=>p.short||p.name)].join(' '),query));
    const shown=filtered(searched,facets,values);
    const byOcc=Object.fromEntries(order.map(k=>[k,shown.filter(o=>(o.sc[0]||'No occasion')===k)]));

    const change = (k: string) => {setTab(k); try { window.scrollTo(0, 0); } catch {} };
    return <div style={{background: dark ? COLOR_3 : COLOR_4, color: ink, minHeight: '100vh', fontFamily: UI_FONT}}>
        <header className="sticky top-0 px-4 py-2" style={{zIndex: 22, background: dark ? COLOR_3 : COLOR_4, borderBottom: '1px solid ' + track}}>
            <div className="mx-auto" style={{maxWidth: 440}}>
                <button onClick={() => onClose(null)} style={{minHeight: 40, color: dark ? COLOR_12 : COLOR_15, fontSize: 15}}>‹ Wardrobe</button>
                <div className={CLASS_4} style={{gap: 12, paddingBottom: 12}}>
                    {piece?.slides?.[0] && <img src={piece.slides[0].url} alt="" style={{width: 64, height: 64, borderRadius: 12, objectFit: 'contain', background: SURFACE}} />}
                    <div style={{minWidth: 0, flex: 1}}><div style={{fontSize: 17, fontWeight: 700}}>{piece?.title || record.name}</div><div style={{fontSize: 13, color: sub}}>{looks.length} active {looks.length === 1 ? 'outfit' : 'outfits'}</div><OwnerLine record={record} table={table}/></div>
                </div>
                {(piece?.outOfStyle || piece?.rejected) && (piece.rejectionReasons?.length || piece.rejectNote) ? <p style={{margin: '0 0 8px', fontSize: 13, color: sub}}>{[piece.rejectionReasons?.join(' · '), piece.rejectNote].filter(Boolean).join(' — ')}</p> : null}
                <div role="tablist" className="flex" style={{gap: 6, background: track, padding: 4, borderRadius: 12}}>
                    {['Outfits', 'Edit'].map(k => <button key={k} role="tab" aria-selected={tab === k} onClick={() => change(k)} style={{flex: 1, minHeight: 40, borderRadius: 9, background: tab === k ? t.pill : 'transparent', color: ink, fontSize: 14, fontWeight: tab === k ? 700 : 500}}>{k}{k === 'Outfits' ? ' (' + looks.length + ')' : ''}</button>)}
                </div>
            </div>
        </header>
        {tab === 'Edit' ? <ItemForm table={table} record={record} onClose={onClose} embedded /> :
            <div className="mx-auto px-4 pt-4 pb-12" style={{maxWidth: 440}}>
                {looks.length ? <>
                    <CompactFilters {...{dark,values,query,setQuery}} groups={facets} rows={searched} onChange={setValues} unit="looks"/>
                    {order.filter(k=>byOcc[k].length).map(k=><section key={k} style={{marginBottom:28}}>
                        <h2 style={{fontSize:17,fontWeight:700,marginBottom:14}}>{k} ({byOcc[k].length})</h2>
                        <div className="flex flex-col" style={{gap:28}}>{byOcc[k].slice().sort((a,b)=>a.num-b.num).map(o=><OutfitCard key={o.record.id} o={o} dark={dark} ink={ink} sub={sub} canEdit={false} layers={{warm:o.warmPieces.length>0,insul:o.insulPieces.length>0}}/>)}</div>
                    </section>)}
                    {!shown.length&&<div style={{textAlign:'center',padding:24,color:sub}}>No matching looks.</div>}
                </> : <div style={{textAlign: 'center', padding: '36px 12px', color: sub}}>Not part of any active outfits yet.</div>}
            </div>}
    </div>;
}
function Wardrobe({table, deckProps, occTerms, activeTab}: any) {
    const records = useScopedRecords(table);
    const outfitRecords = useScopedRecords(deckProps.outfits);
    const {rows} = liveLookRows(deckProps, outfitRecords, records, occTerms?.aliases || {});
    const usage = usageOf(rows);
    const {colorScheme} = useColorScheme();
    const dark = colorScheme === 'dark';
    const fld = (id: string) => fieldIn(table, id);
    const [open, setOpen] = useState<string | null>(null);
    const [values,setValues]=useState<any>({...WARDROBE_STATUS});
    const [query,setQuery]=useState('');
    const [msg, setMsg] = useState<string | null>(null);
    useEffect(() => {
        if (!msg) return;
        const id = setTimeout(() => setMsg(null), 4000);
        return () => clearTimeout(id);
    }, [msg]);

    const ink = dark ? COLOR_0 : COLOR_1;
    const sub = dark ? COLOR_5 : COLOR_6;
    const t = {dark, ink, sub, track: dark ? COLOR_7 : COLOR_2, pill: dark ? COLOR_8 : COLOR_9};
    const str = (r: any, id: string) => (fld(id) ? r.getCellValueAsString(fld(id)).trim() : '');

    const pieces = (records || [])
        .filter((r: any) => wardrobeStyleBucket(str(r, AF.status), str(r, 'Acquisition status')))
        .map((r: any) => {
            const atts: any[] = fld(AF.photos) ? r.getCellValue(fld(AF.photos)) || [] : [];
            const bucket = wardrobeStyleBucket(str(r, AF.status), str(r, 'Acquisition status'));
            return {
                r,
                id: r.id,
                bucket,
                outOfStyle: bucket === OUT_OF_STYLE,
                rejected:!!fld('Reject')&&!!r.getCellValue(fld('Reject')),
                rejectionReasons:readRejections(r,fld('Rejection reasons')),
                rejectNote:fld('Reject reason')?r.getCellValue(fld('Reject reason'))||'':'',
                count: (usage[r.id] || []).length,
                ordered: str(r, AF.status) === 'Unconfirmed' && str(r, 'Acquisition status') === 'Ordered',
                title: str(r, AF.short) || r.name,
                type: str(r, AF.type) || 'Base',
                kind: str(r, AF.category),
                ckey: canonicalCategory(str(r, AF.category)),
                occasions: Array.from(new Set<string>(fld(AF.scenarios) ? ((r.getCellValue(fld(AF.scenarios)) || []) as any[]).map(c => occTerms?.aliases?.[c.name] || c.name) : [])),
                weather: str(r, AF.mode) || 'All',
                search: [r.name, str(r, AF.short), str(r, AF.brand), str(r, AF.category), str(r, AF.color), str(r, AF.type)].join(' ').toLowerCase(),
                slides: atts.map(a => ({id: a.id, url: a.thumbnails?.large?.url || a.url})),
            };
        })
        .sort((a: any, b: any) => LAYER_ORDER.indexOf(a.type) - LAYER_ORDER.indexOf(b.type) || a.title.localeCompare(b.title));

    const close = (m: string | null) => {
        setOpen(null);
        if (m) setMsg(m);
        try {
            window.scrollTo(0, 0);
        } catch {}
    };
    const go = (k: string) => {
        setOpen(k);
        try {
            window.scrollTo(0, 0);
        } catch {}
    };
    if (open) {
        const rec = open === 'new' ? null : (records || []).find((r: any) => r.id === open);
        if (open === 'new') return <ItemForm key={open} table={table} record={null} onClose={close} />;
        if (rec) {
            const piece=pieces.find((p: any) => p.id === open);
            return <PieceDetail key={open} table={table} record={rec} piece={piece} looks={usage[open] || []} occTerms={occTerms} onClose={close} t={t} />;
        }
    }

    const taggedOccasions=Array.from(new Set<string>(pieces.flatMap(p=>p.occasions)));
    const occasionOptions=Array.from(new Set([...(occTerms?.active||taggedOccasions),...taggedOccasions.filter(n=>!occTerms?.aliases?.[n])]));
    const groups=[
      {key:'status',label:'Status',options:[option('Kept','check'),option(OUT_OF_STYLE,'down')],match:(p:any,k:string)=>p.bucket===k},
      {key:'category',label:'Category',options:GARMENT_CATEGORIES.map(c=>option(c,categoryGlyph(c))),match:(p:any,k:string)=>p.ckey===k},
      {key:'occasion',label:'Occasion',options:[...occasionOptions.map(n=>option(n,occTerms?.icons?.[n]||occIcon(n)||'help')),option('~untagged','help','Untagged')],match:(p:any,k:string)=>k==='~untagged'?!p.occasions.length:p.occasions.includes(k)},
      {key:'weather',label:'Weather',options:[option('Hot','sun'),option('Cold','snow'),option('All','☀️❄️','All-season'),...Array.from(new Set(pieces.map(p=>p.weather))).filter(k=>!['Hot','Cold','All'].includes(k)).map(k=>option(k,'help'))],match:(p:any,k:string)=>p.weather===k},
      {key:'usage',label:'Outfit usage',options:[option('0','0','0 outfits'),option('1–2','1–2','1–2 outfits'),option('3+','3+','3 or more outfits')],match:(p:any,k:string)=>k==='0'?p.count===0:k==='1–2'?p.count>=1&&p.count<=2:p.count>=3}
    ];
    const searched=pieces.filter(p=>matchesSearch(p.search,query));
    const shown=filtered(searched,groups,values);
    const filtering=!!query||Object.entries(values).some(([k,v]:any)=>JSON.stringify([...(v||[])].sort())!==JSON.stringify([...((WARDROBE_STATUS as any)[k]||[])].sort()));
    const canAdd=table.hasPermissionToCreateRecords();

    return (
        <div style={{minHeight: '100vh', background: dark ? COLOR_3 : COLOR_4, color: ink, fontFamily: UI_FONT, fontSize: 15, WebkitFontSmoothing: 'antialiased'}} className="pb-12">
            <style>{'.wd-car::-webkit-scrollbar{display:none}'}</style>
            <div className="mx-auto px-4" style={{maxWidth:440,position:'sticky',top:0,zIndex:20,background:dark?COLOR_3:COLOR_4}}>
                <CompactFilters {...{dark,groups,values,query,setQuery}} defaults={WARDROBE_STATUS} rows={searched} onChange={setValues} unit="pieces" active={activeTab!==false} add={canAdd?()=>go('new'):undefined} addLabel="Add piece"/>
            </div>
            <div className="mx-auto px-4 pt-2" style={{maxWidth: 440}}>
                {msg && (
                    <div className="mb-3 flex items-center justify-between rounded-2xl" style={{padding: '12px 16px', background: dark ? 'rgba(48,209,88,0.16)' : '#E8F6EC', gap: 12}}>
                        <span style={{fontSize: 15, fontWeight: 500}}>{msg}</span>
                        <button onClick={() => setMsg(null)} aria-label="Dismiss" style={{color: sub, fontSize: 20, lineHeight: 1, background: 'transparent', border: 'none', cursor: 'pointer', minWidth: 32, minHeight: 32}}>
                            ×
                        </button>
                    </div>
                )}
                <div className={CLASS_15} style={{columnGap: 12, rowGap: 24}}>
                    {shown.map((p: any) => (
                        <PieceCard key={p.id} p={p} onOpen={() => go(p.id)} t={t} occTerms={occTerms} />
                    ))}
                </div>
                {!shown.length && (
                    <div className={CLASS_5}>
                        <div className="text-4xl">🧺</div>
                        <p className="mt-3" style={{fontFamily: TITLE_FONT, fontSize: 22, fontWeight: 600}}>{filtering ? 'No matching pieces' : 'Nothing here yet'}</p>
                    </div>
                )}
            </div>
        </div>
    );
}

// ---------- App shell: one tab bar across Outfits, Wardrobe and Shopping ----------

const SHOP_TABLE = 'Shopping Shortlist';
const TAB_H = 64;

const TAB_ICONS: Record<string, React.ReactNode> = {
    outfits: (
        <>
            <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
        </>
    ),
    shop: (
        <>
            <path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8z" />
            <path d="M9 10V7a3 3 0 0 1 6 0v3" />
        </>
    ),
    wardrobe: (
        <>
            <path d="M10 6.5a2 2 0 1 1 2.8 1.84c-.5.22-.8.7-.8 1.24V10.5" />
            <path d="M12 10.5 3.6 17.2a1 1 0 0 0 .62 1.8h15.56a1 1 0 0 0 .62-1.8L12 10.5z" />
        </>
    ),
};

const TERMS = 'Terms';
// Reads the base's occasion terms (see OccasionTerms) and hands them to Deck.
function readOccasionTerms(table: any, records: any[]): OccasionTerms {
    const tf = (k: string) => fieldIn(table, k);
    const term = tf('Term'), facet = tf('Facet'), order = tf('Order'), icon = tf('Icon'), retiredF = tf('Retired'), mapsTo = tf('Maps to');
    const str = (r: any, f: any) => (f ? r.getCellValueAsString(f).trim() : '');
    const occ = records.filter(r => str(r, facet) === 'Occasion' && str(r, term));
    const live = occ
        .filter(r => !(retiredF && r.getCellValue(retiredF)))
        .sort((a, b) => (Number(order ? a.getCellValue(order) : 0) || 0) - (Number(order ? b.getCellValue(order) : 0) || 0));
    const active = live.map(r => str(r, term));
    const aliases: Record<string, string> = {};
    occ.filter(r => retiredF && r.getCellValue(retiredF)).forEach(r => {
        const to = str(r, mapsTo);
        if (to && active.includes(to)) aliases[str(r, term)] = to;
    });
    const icons: Record<string, string> = {};
    live.forEach(r => {
        const i = str(r, icon);
        if (i) icons[str(r, term)] = i;
    });
    return {active, aliases, icons};
}
function DeckWithTerms({terms, deckProps}: any) {
    const records = useScopedRecords(terms);
    const occTerms = readOccasionTerms(terms, records);
    termIcons = occTerms.icons;
    return <DeckWithScenarios {...deckProps} occTerms={occTerms} />;
}
function DeckWithScenarios(props: any) {
    return props.scenarioTable ? <ScenarioReader {...props} /> : <Deck {...props} scenarioRecords={[]} />;
}
function ScenarioReader(props: any) {
    const table = props.scenarioTable;
    const records = useScopedRecords(table);
    const occasion = fieldIn(table, 'Occasion'), status = fieldIn(table, 'Scenario status'),kind=fieldIn(table,'Kind'),target=fieldIn(table,'Outfit target');
    const scenarioRecords = records.filter(r => occasion && status && ['Active','Planned'].includes(r.getCellValueAsString(status))).map(r => {const raw = r.getCellValueAsString(occasion); return {id:r.id,name:r.name,occ:props.occTerms?.aliases?.[raw] || raw,record:r,standing:kind&&r.getCellValueAsString(kind)==='Standing'&&r.getCellValueAsString(status)==='Active',target:target?r.getCellValue(target):null};});
    return <Deck {...props} scenarioRecords={scenarioRecords} />;
}
function WardrobeWithTerms({terms, deckProps, table, activeTab}: any) {
    const records = useScopedRecords(terms);
    return <Wardrobe table={table} deckProps={deckProps} activeTab={activeTab} occTerms={readOccasionTerms(terms, records)} />;
}


// v4: one current family member; scope at the data boundary, not at card rendering.
// Family-only visibility, NOT authorization / collaborator row-level security.
const FamilyContext = React.createContext<any>(null);
const SINGLE_OWNER = new Set(['Outfits', 'Rules', 'Budget Rules','Gaps']);
const ownerIds = (table: any, record: any): string[] | null => {
    const field = fieldIn(table, 'Users');
    if (!field) return null;
    try {const v = record.getCellValue(field); return Array.isArray(v) ? v.map(x => x.id || x) : v == null ? [] : null;} catch {return null;}
};
function belongs(table: any, record: any, userId: string) {
    const ids = ownerIds(table, record);
    return !!ids && (SINGLE_OWNER.has(table.name) ? ids.length === 1 && ids[0] === userId : !ids.length || ids.includes(userId));
}
function owns(table: any, record: any, userId: string) {
    const ids = ownerIds(table, record);
    return !!ids && ids.length === 1 && ids[0] === userId;
}
function scopedKey(userKey: string, value: string) {return JSON.stringify([[userKey], value]);}
function useScopedRecords(table: any): any[] {
    const ctx = useContext(FamilyContext);
    return ctx?.records[table?.name] || [];
}
function latestFamily(ctx: any) {
    const current = ctx.latest.current;
    if (!current || current.user.id !== ctx.user.id || ctx.selected.current !== ctx.user.id) throw new Error('The family member changed. Open the form again.');
    return current;
}
function verifyLinks(ctx: any, table: any, fields: any) {
    const specs=table.name==='Outfits'?[['Wardrobe Items','My Wardrobe'],['Warm layer','My Wardrobe'],['Insulation','My Wardrobe'],['Dressing Scenarios','Dressing Scenarios'],['Shopping picks','Shopping Shortlist'],['Watchlist origins','Shopping Shortlist']]:table.name==='My Wardrobe'?[['Watchlist source','Shopping Shortlist']]:[];
    for (const [name, target] of specs) {
        const f = fieldIn(table, name);
        if (!f) continue;
        const links = fields[f.id] ?? fields[name];
        if (links == null) continue;
        const allowed = new Set((ctx.records[target] || []).map((r: any) => r.id));
        if (links.some((l: any) => !allowed.has(l.id || l))) throw new Error('An outfit link is outside this member’s wardrobe.');
    }
}
function scopedFields(ctx: any, table: any, fields: any, create: boolean) {
    const userField = fieldIn(table, 'Users'), keyField = fieldIn(table, 'Scoped key');
    if (!userField || !keyField) throw new Error('User scope fields are missing.');
    const result = {...fields};
    if (userField.id in fields || 'Users' in fields) throw new Error('Changing ownership is not allowed here.');
    if (create) result[userField.id] = [{id:ctx.user.id}];
    const primary = fields[table.primaryField.id] ?? fields[table.primaryField.name];
    if (primary != null) result[keyField.id] = scopedKey(ctx.user.key, String(primary));
    else if (create) throw new Error('A name is required.');
    verifyLinks(ctx, table, result);
    return result;
}
async function scopedUpdate(ctx: any, table: any, record: any, fields: any) {
    const current = latestFamily(ctx);
    const r = (current.records[table.name] || []).find((x: any) => x.id === record.id);
    if (!r || !owns(table, r, ctx.user.id)) throw new Error('Only this member’s own records can be edited here.');
    const payload = scopedFields(current, table, fields, false);
    if (table.name === 'Outfits') {
        const l = fieldIn(table, 'Locked'), rejection = fieldIn(table, 'Reject');
        if (l && r.getCellValue(l) && Object.keys(payload).some(k => k !== l.id && k !== l.name && k !== fieldIn(table, 'Reject reason')?.id && k !== 'Reject reason')) throw new Error('Unlock the outfit before editing or rejecting it.');
        if (rejection && payload[rejection.id] === true && l && r.getCellValue(l)) throw new Error('Unlock the outfit before rejecting it.');
    }
    if (!table.hasPermissionToUpdateRecords([{id:r.id, fields:payload}])) throw new Error('No permission to edit this record.');
    return table.updateRecordAsync(r, payload);
}
async function scopedCreate(ctx: any, table: any, fields: any) {
    const current = latestFamily(ctx);
    const payload = scopedFields(current, table, fields, true);
    if (table.name === 'Outfits') {
        const number = fieldIn(table, 'No.');
        if (!number) throw new Error('Outfit number field is missing.');
        const nums = (current.ownedOutfits || []).map((r: any) => Number(r.getCellValue(number)) || 0);
        if (nums.filter((x:number) => x > 0).length !== new Set(nums.filter((x:number) => x > 0)).size) throw new Error('Duplicate outfit numbers need review before adding.');
        const next = Math.max(0, current.reserved.current, ...nums) + 1;
        current.reserved.current = next;
        payload[number.id] = next;
    }
    if (!table.hasPermissionToCreateRecords([{fields:payload}])) throw new Error('No permission to create this record.');
    return table.createRecordAsync(payload);
}
async function auditRejection(ctx:any,table:any,record:any,action:string,labels:string[],note:string){
 try{const current=latestFamily(ctx),d=current.decisions,link=table.name==='Outfits'?'Looks':table.name==='My Wardrobe'?'Pieces':'Picks';
 const title=action+' · '+record.name+' · '+new Date().toISOString();
 await scopedCreate(current,d,{Decision:title,Date:today(),Kind:{name:action==='Reject look'?'Reject look':action==='Pick passed'?'Pick passed':'Note'},'Made by':{name:'Person'},'Recorded by':'Manual',Reason:['Rejection reasons: '+(labels.join(', ')||'none'),note].filter(Boolean).join('\n'),[link]:[{id:record.id}]});
 }catch{window.alert('Feedback saved. The separate Decisions history entry could not be recorded.');}
}
function OwnerLine({record, table}: any) {
    const ctx = useContext(FamilyContext);
    if (!ctx) return null;
    const ids = record && table ? ownerIds(table, record) : [ctx.user.id];
    const label = ids?.length ? ids.map((id:string) => ctx.names[id] || 'Family member').join(', ') : 'Everyone';
    return <div style={{fontSize:13, opacity:.7, padding:'6px 0'}} aria-label={'Users: '+label}>For {label}</div>;
}
function selectTerms(table:any, records:any[], userId:string) {
    const groups:Record<string,any[]> = {};
    for (const r of records) {
        const term = fieldIn(table,'Term'), facet=fieldIn(table,'Facet');
        if (!term || !facet) continue;
        const k=JSON.stringify([r.getCellValueAsString(facet),r.getCellValueAsString(term)]);
        (groups[k] ||= []).push(r);
    }
    return Object.values(groups).flatMap(rows => {
        const own = rows.filter(r=>owns(table,r,userId));
        const shared = rows.filter(r=>(ownerIds(table,r)||[]).length>0);
        const global = rows.filter(r=>!(ownerIds(table,r)||[]).length);
        const eligible=own.length?own:shared.length?shared:global;
        return eligible.length===1?eligible:[];
    });
}
function FamilyData({tables, user, names, selected, tab, setTab}:any) {
    const wardrobe = useRecords(tables.wardrobe), rawLooks = useRecords(tables.outfits), picks = useRecords(tables.shop),
        scenarios = useRecords(tables.scenarioTable), terms = useRecords(tables.terms);
    const latest=useRef<any>(null), reserved=useRef(0);
    const visible=(t:any, rs:any[])=>rs.filter(r=>belongs(t,r,user.id));
    const records:Record<string,any[]> = {'My Wardrobe':visible(tables.wardrobe,wardrobe),'Shopping Shortlist':visible(tables.shop,picks),'Dressing Scenarios':visible(tables.scenarioTable,scenarios),'Terms':selectTerms(tables.terms,visible(tables.terms,terms),user.id)};
    const ownedOutfits=visible(tables.outfits,rawLooks);
    const linkSpecs=[['Wardrobe Items','My Wardrobe'],['Warm layer','My Wardrobe'],['Insulation','My Wardrobe'],['Dressing Scenarios','Dressing Scenarios'],['Shopping picks','Shopping Shortlist'],['Watchlist origins','Shopping Shortlist']].filter(([name])=>!!fieldIn(tables.outfits,name));
    const idsByTable:Record<string,Set<string>>={};
    for (const [name, rows] of Object.entries(records)) idsByTable[name]=new Set(rows.map(r=>r.id));
    records.Outfits=ownedOutfits.filter(r=>linkSpecs.every(([field,target])=>{
        const f=fieldIn(tables.outfits,field);
        return !!f && ((r.getCellValue(f)||[]) as any[]).every(l=>idsByTable[target].has(l.id||l));
    }));
    const invalid=rawLooks.filter(r=>{const ids=ownerIds(tables.outfits,r);return !ids || ids.length!==1 && (ids.length===0 || ids.includes(user.id));}).length + ownedOutfits.length-records.Outfits.length;
    const ctx={records,ownedOutfits,user,names,latest,reserved,selected,decisions:tables.decisions};
    latest.current=ctx;
    termIcons=readOccasionTerms(tables.terms,records.Terms).icons;
    return <FamilyContext.Provider value={ctx}>{invalid>0 && <div role="status" className="px-4 py-2 text-sm" style={{color:'#D97706'}}>{invalid} outfit record(s) hidden because ownership or links need review.</div>}<MemberApp tables={tables} tab={tab} setTab={setTab}/></FamilyContext.Provider>;
}

function App() {
    const base = useBase();
    const tables={users:tableIn(base,'Users'),outfits:tableIn(base,OUTFITS),wardrobe:tableIn(base,WARDROBE),shop:tableIn(base,SHOP_TABLE),terms:tableIn(base,TERMS),scenarioTable:tableIn(base,'Dressing Scenarios'),gaps:tableIn(base,'Gaps'),decisions:tableIn(base,'Decisions')};
    if (Object.values(tables).some(t=>!t) || Object.values(tables).filter(t=>t!==tables.users).some(t=>!fieldIn(t,'Users'))) return <div className="p-4 text-sm">Family wardrobe setup is incomplete.</div>;
    return <FamilyPicker tables={tables}/>;
}
function FamilyPicker({tables}:any) {
    const users=useRecords(tables.users);
    const {colorScheme}=useColorScheme();
    const dark=colorScheme==='dark';
    const bg=dark?COLOR_3:COLOR_4,ink=dark?COLOR_0:COLOR_1;
    const keyField=fieldIn(tables.users,'User key'), activeField=fieldIn(tables.users,'Active');
    const mapped=users.map(r=>({id:r.id,name:r.name,key:keyField?r.getCellValueAsString(keyField):'',active:!!activeField&&!!r.getCellValue(activeField)}));
    const members=mapped.filter(u=>u.active&&u.key);
    const names=Object.fromEntries(mapped.map(u=>[u.id,u.name]));
    const storage='family.wardrobe.currentUser';
    const [id,setId]=useState(()=>{try{return window.localStorage.getItem(storage)||'';}catch{return '';}});
    const selected=useRef(id);
    const [tab,setTabRaw]=useState(()=>typeof INITIAL_TAB!=='undefined'?INITIAL_TAB:'outfits');
    const [open,setOpen]=useState(false);
    const member=members.find(u=>u.id===id);
    const avatar=(u:any,size=30)=><span aria-hidden="true" className={CLASS_2} style={{width:size,height:size,borderRadius:999,background:dark?'#55555A':'#E7E3DE',color:ink,fontSize:12,fontWeight:700,flexShrink:0}}>{u?.name?u.name.slice(0,1).toUpperCase():<Icon name="person" size={17}/>}</span>;
    selected.current=member?.id||'';
    const choose=(v:string)=>{selected.current=v;setId(v);setOpen(false);try{window.localStorage.setItem(storage,v);window.scrollTo(0,0);}catch{}};
    const setTab=(k:string)=>{setTabRaw(k);setOpen(false);try{window.scrollTo(0,0);}catch{}};
    const tabs=[['outfits','Outfits'],['wardrobe','Wardrobe'],['shop','Shopping'],['insights','Insights']];
    return <div style={{background:bg,color:ink,minHeight:'100vh',fontFamily:UI_FONT}}>
      <div className="family-main">{member?<FamilyData key={member.id} tables={tables} user={member} names={names} selected={selected} tab={tab} setTab={setTab}/>:<div className="mx-auto px-4 py-10 text-center" style={{maxWidth:440}}>{members.length?'Choose a family member below to see their wardrobe.':'No family member has been activated yet.'}</div>}</div>
      <nav aria-label="Pages" className="fixed left-0 right-0 flex justify-center" style={{bottom:0,height:TAB_H,zIndex:80,background:dark?'#1C1C1E':'#FFF',boxShadow:'0 -3px 10px #0002',paddingBottom:'env(safe-area-inset-bottom)'}}>
      <div className="flex w-full" style={{maxWidth:440}}>
       {tabs.map(([k,label])=><button key={k} aria-current={tab===k?'page':undefined} onClick={()=>setTab(k)} className="flex flex-1 flex-col items-center justify-center" style={{gap:3,color:tab===k?ink:dark?COLOR_5:COLOR_6,border:0,background:'none',minWidth:0,minHeight:44}}>{k==='insights'?<Glyph name="bulb"/>:<svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{TAB_ICONS[k]}</svg>}<span style={{fontSize:10,lineHeight: '12px',fontWeight:tab===k?650:500,textAlign:'center'}}>{label}</span></button>)}
       <div style={{flex:1,minWidth:0,position:'relative',display:'flex',justifyContent:'center'}}><button aria-label="Choose family member" aria-haspopup="listbox" aria-expanded={open} onClick={()=>setOpen(!open)} className="flex flex-col items-center justify-center" style={{border:0,background:'none',color:ink,gap:3,width:'100%',minWidth:0,minHeight:44,padding:0,boxSizing:'border-box',overflow:'hidden'}}><span style={{position:'relative',display:'flex',alignItems:'center',justifyContent:'center',width:24,height:24,flexShrink:0}}>{avatar(member,24)}<span style={{position:'absolute',left:'100%',top:5}}><Icon name="chevron" size={13}/></span></span><span style={{display:'block',width:'100%',textAlign:'center',fontSize:10,lineHeight:'12px',fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{member?.name||'Person'}</span></button>
        {open&&<div role="listbox" aria-label="Family members" style={{position:'absolute',right:0,bottom:'100%',minWidth:170,borderRadius:14,padding:8,background:dark?'#242426':'#FFF',boxShadow:'0 5px 24px #0005'}}>{members.map(u=><button key={u.id} role="option" aria-selected={u.id===id} onClick={()=>choose(u.id)} className={CLASS_0} style={{...raised(dark,u.id===id),width:'100%',minHeight:44,padding:'0 8px',gap:6,marginBottom:5}}>{avatar(u)}<span style={{flex:1,textAlign:'left'}}>{u.name}</span>{u.id===id&&'✓'}</button>)}</div>}
       </div>
      </div></nav>
    </div>;
}
function MemberApp({tables,tab,setTab}:any) {
    const {outfits,wardrobe,shop,terms,scenarioTable}=tables;
    const {colorScheme}=useColorScheme();
    const dark=colorScheme==='dark';
    const of = (id: string) => fieldIn(outfits, id);
    const wf = (id: string) => fieldIn(wardrobe, id);
    const deckProps = {
        outfits,
        wardrobe,
        shop,terms,
        items: of('Wardrobe Items'),
        scenarios: of('Dressing Scenarios'),
        scenarioTable,
        personImage: of('On-person image'),
        personSignature: of('On-person image signature'),
        reject: of('Reject'),
        reason: of('Reject reason'),
        rejectionReasons:of('Rejection reasons'),
        locked: of('Locked'),
        purpose: of('Occasion'),
        warm: of('Warm layer'),
        insul: of('Insulation'),
        retired: of('Retired'),
        num: of('No.'),
        picks: of('Shopping picks'),
        wmode: wf('Weather mode'),
        photos: wf('Photos'),
        category: wf('Category'),
        crop: wf('Collage crop'),
        cutout: wf('Collage cutout'),
        short: wf('Short name'),
        updatedBy: of('Last updated by'),
        // The schema names this field Layer; older bases called it Type.
        wtype: wf('Layer') || wf('Type'),
        wstatus: wf('Status'),
        acquisition: wf('Acquisition status'),
        active:tab==='outfits',
    };

    const ink = dark ? COLOR_0 : COLOR_1;
    const sub = dark ? '#8E8E93' : '#8A8A8E';
    return (
        <div style={{background: dark ? COLOR_3 : COLOR_4, minHeight: '100vh'}}>
            <div style={{display: tab === 'outfits' ? 'block' : 'none', paddingBottom: TAB_H}}>
                {deckProps.items && deckProps.photos && deckProps.category ? (
                    terms && fieldIn(terms, 'Term') && fieldIn(terms, 'Facet') ? (
                        <DeckWithTerms terms={terms} deckProps={deckProps} />
                    ) : (
                        <DeckWithScenarios {...deckProps} occTerms={null} />
                    )
                ) : (
                    <div className="p-4 text-sm">Outfit fields are missing.</div>
                )}
            </div>
            <div style={{display: tab === 'shop' ? 'block' : 'none', paddingBottom: TAB_H}}>
                <Shop shop={shop} outfits={outfits} wardrobe={wardrobe} terms={terms} activeTab={tab==='shop'} />
            </div>
            <div style={{display: tab === 'wardrobe' ? 'block' : 'none', paddingBottom: TAB_H}}>
                {terms && fieldIn(terms, 'Term') && fieldIn(terms, 'Facet') ? <WardrobeWithTerms table={wardrobe} deckProps={deckProps} terms={terms} activeTab={tab==='wardrobe'} /> : <Wardrobe table={wardrobe} deckProps={deckProps} occTerms={null} activeTab={tab==='wardrobe'} />}
            </div>

            <div style={{display:tab==='insights'?'block':'none',paddingBottom:TAB_H}}>
              <InsightsPanel tables={tables} active={tab==='insights'} dark={dark}/>
            </div>
        </div>
    );
}

function InsightsPanel({tables,dark,active}:any){
 const family=useContext(FamilyContext);
 const p={bg:dark?COLOR_3:COLOR_4,card:dark?COLOR_18:COLOR_9,ink:dark?COLOR_0:COLOR_1,muted:dark?COLOR_5:COLOR_6,accent:dark?'#A8C5A6':'#35654A',shadow:'0 3px 9px #0003'};
 const button={...raised(dark),padding:'10px 14px',minHeight:44,fontWeight:600};
 return <div className="mx-auto px-4" style={{maxWidth:440}}><Insights t={{gaps:tables.gaps,ward:tables.wardrobe,terms:tables.terms,decisions:tables.decisions}} user={family.user} selected={family.selected} p={p} button={button} dark={dark} activeTab={active} scopedTermsRecords={family.records.Terms} scopedWard={family.records['My Wardrobe']}/></div>;
}

initializeBlock({interface: () => <App />});
