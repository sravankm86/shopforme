import React, {useContext, useEffect, useMemo, useRef, useState} from 'react';
import {initializeBlock, useBase, useRecords, useColorScheme} from '@airtable/blocks/interface/ui';
import {FieldType} from '@airtable/blocks/interface/models';

// Short JSX factory for the compiled Airtable deployment payload (build.sh).
const h = React.createElement, Fragment = React.Fragment;

const SLOT: Record<string, number> = {
    outerwear: 0,
    overshirt: 0,
    jacket: 0,
    sweaters: 1,
    sweater: 1,
    sweatshirt: 1,
    hoodie: 1,
    shirt: 2,
    shirts: 2,
    polo: 2.5,
    tops: 2.5,
    't-shirt': 2.5,
    'one-pieces': 2,
    sets: 2,
    bottoms: 3,
    pants: 3,
    jeans: 3,
    trousers: 3,
    shorts: 3,
    shoes: 4,
    boots: 4,
    'derby shoes': 4,
    sneakers: 4,
    loafers: 4,
    accessories: 5,
};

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
    source?: 'Wardrobe' | 'Watchlist';
    ordered?: boolean;
};

const SURFACE = '#F3F0EB';
const UI_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, "Segoe UI", Roboto, sans-serif';
const TITLE_FONT = 'ui-serif, "New York", "Iowan Old Style", "Charter", Georgia, serif';

const ICONS: Record<string, React.ReactNode> = {
    up: (
        <>
            <path d="M7 10v12" />
            <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
        </>
    ),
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
    // Three chips. The keys are the stored bands; the labels are what the person sees.
    {key: 'Hot', icon: '☀️', label: 'Hot, over 70°F', short: 'Hot', group: 0},
    {key: 'Pleasant', icon: '❄️', label: 'Cool, under 70°F', short: 'Cool', group: 1},
    {key: 'Cool', icon: '🧥', plus: true, label: 'Cool with a warm layer', short: 'Warm layer', group: 1},
];
// Occasions come from the base, not the code: Terms records with Facet
// Occasion. Active terms (Retired unticked) are the chips, in Order; a retired
// term with Maps to shows its looks under that term. With no Terms table or no
// occasion terms, the chips fall back to the Occasion field's choices that have
// looks or a known icon. termIcons holds each term's own Icon (set by App).
type OccasionTerms = {active: string[]; aliases: Record<string, string>; icons: Record<string, string>};
let termIcons: Record<string, string> = {};
const occIcon = (n: string) => termIcons[n] || SCENARIO_ICON[n] || '';
const BAND_KEYS = WEATHERS.map(w => w.key);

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

function FilterRow(props: {
    label: string;
    items: {key: string; icon: string; label: string; plus?: boolean; group?: number}[];
    value: string;
    onChange: (v: string) => void;
    count: (k: string) => number;
    hideZero?: boolean;
    ink: string;
    sub: string;
    pill: string;
    dark: boolean;
}) {
    const {label, items, value, onChange, count, hideZero, ink, sub, pill, dark} = props;
    const stack = items.length > 5;
    return (
        <div className="flex items-center" style={{padding: '2px 6px 2px 10px', gap: 6}}>
            <div style={{width: 58, flexShrink: 0, color: sub, fontSize: 12, fontWeight: 600, letterSpacing: '0.02em'}}>{label}</div>
            <div role="radiogroup" aria-label={label} className="flex flex-1" style={{gap: 2, minWidth: 0}}>
                {items.map((it, idx) => {
                    const on = value === it.key;
                    const sep = idx > 0 && it.group !== undefined && items[idx - 1].group !== it.group;
                    const n = count(it.key);
                    const empty = n === 0 && !on;
                    const isText = it.icon === 'All';
                    return (
                        <React.Fragment key={it.key}>
                        {sep && (
                            <div
                                aria-hidden="true"
                                style={{width: 1, alignSelf: 'stretch', margin: '8px 4px', flexShrink: 0, background: dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.16)'}}
                            />
                        )}
                        <button
                            role="radio"
                            aria-checked={on}
                            aria-label={`${it.label}, ${n ? n : 'no'} ${n === 1 ? 'look' : 'looks'}`}
                            title={it.label}
                            onClick={() => onChange(it.key)}
                            className={stack ? 'flex flex-1 flex-col items-center justify-center rounded-xl' : 'flex flex-1 items-center justify-center rounded-xl'}
                            style={{
                                height: stack ? 46 : 44,
                                minWidth: 0,
                                gap: stack ? 2 : 4,
                                background: on ? pill : 'transparent',
                                boxShadow: on ? (dark ? '0 1px 2px rgba(0,0,0,0.5)' : '0 1px 3px rgba(0,0,0,0.10), 0 1px 1px rgba(0,0,0,0.04)') : 'none',
                                opacity: empty ? 0.35 : 1,
                                transition: 'background 160ms ease, box-shadow 160ms ease',
                                color: ink,
                                border: 'none',
                                cursor: 'pointer',
                            }}
                        >
                            {it.plus && <span style={{fontSize: 13, fontWeight: 700, color: on ? ink : sub, lineHeight: 1, marginRight: -2}}>+</span>}
                            <span style={{fontSize: isText ? 13 : 17, fontWeight: isText ? 600 : 400, lineHeight: 1, filter: on || isText ? 'none' : 'saturate(0.85)'}}>
                                {it.icon}
                            </span>
                            {!(hideZero && n === 0) && (
                            <span
                                style={{
                                    fontSize: 12,
                                    fontWeight: on ? 700 : 500,
                                    color: on ? ink : sub,
                                    fontVariantNumeric: 'tabular-nums',
                                    lineHeight: 1,
                                }}
                            >
                                {n}
                            </span>
                            )}
                        </button>
                        </React.Fragment>
                    );
                })}
            </div>
        </div>
    );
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
function outfitSignature(note: string, ...groups: {id: string}[][]) {
    return 'v2:' + JSON.stringify([...outfitComponents(groups), noteHash(note)]);
}
function signatureMatches(stored: string, note: string, ...groups: {id: string}[][]) {
    return stored === outfitSignature(note, ...groups) || (!note && stored === 'v1:' + JSON.stringify(outfitComponents(groups)));
}
function liveLookRows(props: any, outfitRecords: any[], wardrobeRecords: any[], aliases: Record<string, string>) {
    const {items, scenarios, reason, photos, category, locked, purpose, warm, insul, wmode, crop, cutout, short, num, updatedBy, wtype, wstatus, acquisition, personImage, personSignature} = props;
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
            const maxImages = ids[1].length ? 2 : 1;
            const urls = att.map(a => a?.thumbnails?.large?.url || a?.url || '');
            const aiImages = personSignature && signatureMatches(r.getCellValueAsString(personSignature), note, ...ids) && att.length >= 1 && att.length <= maxImages && urls.every(Boolean) ? urls : [];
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
    // Tapping the selected chip again clears it; no chip selected means no filter.
    // Both choices are remembered on the device.
    const [scenario, setScenarioRaw] = useState<string>(() => {
        try {
            return window.localStorage.getItem('outfits.scen2.'+family.user.id) || '';
        } catch {
            return '';
        }
    });
    const setScenario = (k: string) => {
        const v = k === scenario ? '' : k;
        setScenarioRaw(v);
        try {
            window.localStorage.setItem('outfits.scen2.'+family.user.id, v);
        } catch {}
    };
    const [temp, setTempRaw] = useState<string>(() => {
        try {
            const v = window.localStorage.getItem('outfits.weather2.'+family.user.id);
            if (v === null) return 'Pleasant';
            if (v === 'Cold') return 'Cool';
            return v === '' || BAND_KEYS.includes(v) ? v : 'Pleasant';
        } catch {
            return 'Pleasant';
        }
    });
    const setTemp = (k: string) => {
        const v = k === temp ? '' : k;
        setTempRaw(v);
        try {
            window.localStorage.setItem('outfits.weather2.'+family.user.id, v);
        } catch {}
    };
    const [editing, setEditing] = useState<any>(null);
    const [lockFilter, setLockFilter] = useState('All');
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
    const isHome = (x: any) => x.sc.includes('Home');
    // Hot: Hot base. Cool (band Pleasant): Cool base. Warm layer (band Cool):
    // Cool base + a warm or insulated layer, never Home.
    const isCoolBase = (x: any) => x.lookMode !== 'Hot' && (!x.shorts || x.sc.includes('Workout') || isHome(x));
    const fitsWeather = (x: any, t: string) => {
        if (!t) return true;
        if (t === 'Hot') return x.lookMode !== 'Cold';
        if (t === 'Pleasant') return isCoolBase(x);
        if (isHome(x) || x.lookMode === 'Hot') return false;
        if (x.shorts && !x.sc.includes('Workout')) return false;
        if (t === 'Cool') return x.warmPieces.length > 0 || x.insulPieces.length > 0;
        return false;
    };
    const fitsScenario = (x: any, s: string) => !s || x.sc.includes(s);
    const occasion = scenarioOptions.includes(scenario) ? scenario : '';
    const weatherItems = WEATHERS;
    const band = weatherItems.some(w => w.key === temp) ? temp : '';
    const filtered = rows.filter(x => fitsScenario(x, occasion) && fitsWeather(x, band));
    const matchesLock = (x: any, k: string) => k === 'All' || (k === 'Locked' ? x.isLocked : !x.isLocked);
    const shown = filtered.filter(x => matchesLock(x, lockFilter));
    // Filters apply top to bottom: Weather (top row) counts are totals,
    // Occasion counts are within the selected weather.
    const weatherCount = (t: string) => rows.filter(x => fitsWeather(x, t)).length;
    const scenarioCount = (s: string) => rows.filter(x => fitsScenario(x, s) && fitsWeather(x, band)).length;
    const scenarioItems = scenarioOptions.map(n => ({key: n, icon: occIcon(n) || n.slice(0, 2), label: n}));
    // Which layers a look shows for the chosen weather.
    const layersFor = (x: any) => {
        if (isHome(x)) return {warm: false, insul: false};
        if (!band) return {warm: x.warmPieces.length > 0, insul: x.insulPieces.length > 0};
        if (band === 'Cool') return {warm: true, insul: true};
        return {warm: false, insul: false};
    };

    const canEdit = !!reject && outfits.hasPermissionToUpdateRecords();

    const doReject = async (o: any, why: string) => {
        const fields: any = {[reject.id]: true};
        if (reason && why !== o.note) fields[reason.id] = why;
        await scopedUpdate(family, outfits, o.record, fields);
        setUndo({record: o.record, name: o.num ? `#${o.num}` : o.name, prev: o.note});
    };
    const saveNote = async (o: any, text: string) => {
        if (!reason) return;
        await scopedUpdate(family, outfits, o.record, {[reason.id]: text});
    };
    const doUndo = async () => {
        if (!undo) return;
        const fields: any = {[reject.id]: false};
        if (reason) fields[reason.id] = undo.prev || '';
        await scopedUpdate(family, outfits, undo.record, fields);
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
        setTempRaw('');
        setLockFilter('All');
    };
    useEffect(() => {
        if (!undo) return;
        const t = setTimeout(() => setUndo(null), 6000);
        return () => clearTimeout(t);
    }, [undo]);

    const pageBg = dark ? '#111113' : '#FAFAF8';
    const ink = dark ? '#F5F5F7' : '#1D1D1F';
    const sub = dark ? '#A1A1A6' : '#6E6E73';
    const track = dark ? '#2C2C2E' : '#EEEDEA';
    const pill = dark ? '#48484A' : '#FFFFFF';

    return (
        <div style={{minHeight: '100vh', background: pageBg, color: ink, fontFamily: UI_FONT, fontSize: 15, WebkitFontSmoothing: 'antialiased'}} className="pb-12">
            <div
                className="sticky top-0 px-4 pb-1 pt-2"
                style={{
                    zIndex: 20,
                    background: dark ? 'rgba(17,17,19,0.86)' : 'rgba(250,250,248,0.86)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                }}
            >
                <div className="mx-auto flex flex-col" style={{maxWidth: 440}}>
                    <div className="overflow-hidden rounded-2xl" style={{background: track}}>
                        <FilterRow
                            label="Weather"
                            items={weatherItems}
                            value={band}
                            onChange={setTemp}
                            count={weatherCount}
                            hideZero
                            ink={ink}
                            sub={sub}
                            pill={pill}
                            dark={dark}
                        />
                        <div style={{height: 1, margin: '0 12px', background: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'}} />
                        <FilterRow
                            label="Occasion"
                            items={scenarioItems}
                            value={occasion}
                            onChange={setScenario}
                            count={scenarioCount}
                            ink={ink}
                            sub={sub}
                            pill={pill}
                            dark={dark}
                        />
                    </div>
                    <div className="flex items-center justify-between" style={{marginTop: 2, gap: 6, color: sub, fontSize: 13, fontWeight: 500}}>
                        <span aria-live="polite" style={{color: ink, fontWeight: 600, whiteSpace: 'nowrap'}}>
                            {shown.length} {shown.length === 1 ? 'look' : 'looks'}
                        </span>
                        <div className="flex items-center" style={{gap: 12, minWidth: 0}}>
                            {locked && (
                                <div role="group" aria-label="Filter by lock" className="flex items-center" style={{flexShrink: 0, gap: 0, border: `1px solid ${dark ? '#404044' : '#DAD8D3'}`, borderRadius: 12, overflow: 'hidden'}}>
                                    {(['Locked', 'Unlocked'] as const).map(k => {
                                        const on = lockFilter === k;
                                        return (
                                            <button key={k} aria-label={k === 'Locked' ? 'Show locked looks only' : 'Show unlocked looks only'} title={k} aria-pressed={on} onClick={() => setLockFilter(on ? 'All' : k)} className="flex items-center justify-center" style={{width: 44, height: 44, borderRadius: 0, border: 0, borderLeft: k === 'Unlocked' ? `1px solid ${dark ? '#404044' : '#DAD8D3'}` : 'none', background: on ? track : 'transparent', color: on ? ink : sub, cursor: 'pointer'}}>
                                                <Icon name={k === 'Locked' ? 'lock' : 'unlock'} size={18} filled={on && k === 'Locked'} />
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            {locked && canCreate && <span aria-hidden="true" style={{height: 26, width: 1, background: dark ? '#404044' : '#DAD8D3'}} />}
                            {canCreate && <button aria-label="Add outfit" title="Add outfit" onClick={() => setEditing({isCreate: true, pieces: [], warmPieces: [], insulPieces: [], occ: occasion})} className="flex items-center justify-center" style={{width: 44, height: 44, flexShrink: 0, background: dark ? '#F5F5F7' : '#000', color: dark ? '#111113' : '#FFF', border: 0, borderRadius: '50%', cursor: 'pointer'}}><Icon name="plus" size={24} /></button>}
                        </div>
                    </div>
                </div>
            </div>

            <div className="mx-auto flex flex-col px-4 pt-2" style={{maxWidth: 440, gap: 24}}>
                {shown.map(o => (
                    <OutfitCard
                        key={o.record.id}
                        o={o}
                        dark={dark}
                        ink={ink}
                        sub={sub}
                        canEdit={canEdit}
                        hasLock={!!locked}
                        hasNote={!!reason}
                        onReject={(why: string) => doReject(o, why)}
                        onSaveNote={(t: string) => saveNote(o, t)}
                        onLock={() => toggleLock(o)}
                        onEdit={() => setEditing(o)}
                        canOverride={canOverride}
                        layers={layersFor(o)}
                        surfaceBg={pageBg}
                    />
                ))}
                {!shown.length && (
                    <div className="mt-16 flex flex-col items-center text-center">
                        <div className="text-4xl">✨</div>
                        <p className="mt-3" style={{fontFamily: TITLE_FONT, fontSize: 22, fontWeight: 600}}>
                            {band === 'Cool' ? 'No warm layer yet' : 'No looks here yet'}
                        </p>
                    </div>
                )}
            </div>
            {undo && (
                <div
                    className="fixed left-1/2 flex items-center gap-3 rounded-full px-4"
                    style={{
                        bottom: TAB_H + 16,
                        transform: 'translateX(-50%)',
                        height: 44,
                        background: dark ? '#F5F5F7' : '#1D1D1F',
                        color: dark ? '#1D1D1F' : '#FFFFFF',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
                        zIndex: 50,
                    }}
                >
                    <span>Hid {undo.name}</span>
                    <button onClick={doUndo} style={{fontWeight: 600, color: dark ? '#0A84FF' : '#64D2FF'}}>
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

function OutfitCard({o, dark, ink, sub, canEdit, hasLock, hasNote, onReject, onSaveNote, onLock, onEdit, canOverride, layers}: any) {
    const [fold, setFold] = useState<{warm: boolean; insul: boolean}>({warm: false, insul: false});
    const [names, setNames] = useState(false);
    const [mediaIndex, setMediaIndex] = useState(0);
    const mediaRef = useRef<HTMLDivElement>(null);
    const aiImages: string[] = o.aiImages || [];
    useEffect(() => {setMediaIndex(0); if (mediaRef.current) mediaRef.current.scrollLeft = 0;}, [o.record.id, aiImages.join('|')]);
    const [mode, setMode] = useState<null | 'down' | 'note'>(null);
    const [text, setText] = useState('');
    const [saving, setSaving] = useState(false);
    const rateable = canEdit && !o.isLocked;

    const pieces: Piece[] = o.pieces;
    const uppers = pieces.filter(p => p.slot < 3);
    const lowers = pieces.filter(p => p.slot === 3);
    const shoes = pieces.filter(p => p.slot === 4);
    const extras = pieces.filter(p => p.slot > 4);
    const main = uppers[0] || pieces[0];
    const accent = main?.accent || '#B8B0A4';
    const surface = mix(accent, SURFACE, 0.1);
    const leftCol = uppers.length ? uppers : lowers;
    const rightTop = uppers.length ? lowers : [];
    const layerFlex = (i: number, n: number) => (n > 1 ? (i === 0 ? 3 : 1.7) : 1);

    const iconBtn = (on: boolean, tint: string) => ({
        width: 44,
        height: 44,
        borderRadius: 999,
        color: on ? tint : sub,
        background: 'transparent',
        transition: 'color 160ms ease',
    });
    const green = dark ? '#30D158' : '#248A3D';
    const red = dark ? '#FF453A' : '#D70015';
    const blue = dark ? '#0A84FF' : '#0066CC';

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
            if (mode === 'down') await onReject(text);
            else await onSaveNote(text);
        } finally {
            setSaving(false);
            close();
        }
    };

    return (
        <article>
            <div className="relative">
            <div ref={mediaRef} aria-label={aiImages.length ? 'Outfit images, swipe for all AI try-ons and wardrobe collage' : undefined} onScroll={e => {const el = e.currentTarget; if (aiImages.length && el.clientWidth) setMediaIndex(Math.max(0, Math.min(aiImages.length, Math.round(el.scrollLeft / el.clientWidth))));}} style={aiImages.length ? {display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch'} as any : undefined}>
              {aiImages.map((url, i) => <div key={i} style={{flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start', aspectRatio: '1 / 1', borderRadius: 24, background: surface, position: 'relative', overflow: 'hidden'}}>
                  <img src={url} alt={i === 1 ? "AI-generated try-on without the warm layer" : "AI-generated try-on of the complete outfit, all layers"} draggable={false} style={{width: '100%', height: '100%', objectFit: 'contain'}} />
                  <span role="img" aria-label="AI-generated image" title="AI-generated image" className="flex items-center" style={{position: 'absolute', top: 12, left: 12, gap: 4, background: 'rgba(255,255,255,0.92)', color: '#1D1D1F', borderRadius: 999, padding: '5px 9px', fontSize: 12, fontWeight: 600, boxShadow: '0 1px 4px rgba(0,0,0,0.12)'}}><Icon name="sparkles" size={14} />AI</span>
              </div>)}
              <div style={aiImages.length ? {flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start'} : undefined}>
            <div
                onClick={() => setNames(n => !n)}
                className="relative select-none overflow-hidden"
                style={{
                    borderRadius: 24,
                    background: surface,
                    aspectRatio: '1 / 1',
                    cursor: 'pointer',
                    boxShadow: dark
                        ? '0 16px 32px rgba(0,0,0,0.5)'
                        : '0 1px 2px rgba(0,0,0,0.04), 0 16px 32px -16px rgba(60,40,20,0.24)',
                }}
            >
                <div className="absolute inset-0 flex" style={{padding: 24, gap: 8}}>
                    <div className="flex min-w-0 flex-col" style={{gap: 8, flex: rightTop.length || shoes.length ? 1.45 : 1}}>
                        {leftCol.map((p, i) => (
                            <div key={p.id} className="flex min-h-0" style={{flex: layerFlex(i, leftCol.length)}}>
                                <Cut p={p} />
                            </div>
                        ))}
                    </div>
                    {(rightTop.length > 0 || shoes.length > 0 || extras.length > 0) && (
                        <div className="flex min-w-0 flex-col" style={{gap: 8, flex: 1}}>
                            {rightTop.map(p => (
                                <div key={p.id} className="flex min-h-0" style={{flex: 7}}>
                                    <Cut p={p} />
                                </div>
                            ))}
                            {shoes.map(p => (
                                <div key={p.id} className="flex min-h-0" style={{flex: 3}}>
                                    <Cut p={p} />
                                </div>
                            ))}
                            {extras.map(p => (
                                <div key={p.id} className="flex min-h-0" style={{flex: 2}}>
                                    <Cut p={p} />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                {names && (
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
                            color: '#1D1D1F',
                        }}
                    >
                        {pieces.map(p => (
                            <div key={p.id} className="truncate">
                                {p.name}
                            </div>
                        ))}
                    </div>
                )}
            </div>
              </div>
            </div>
            {aiImages.length > 0 && <div className="pointer-events-none absolute flex justify-center" aria-hidden="true" style={{left: 0, right: 0, bottom: 10, gap: 5}}>
                {Array.from({length: aiImages.length + 1}, (_, i) => i).map(i => <span key={i} style={{width: 6, height: 6, borderRadius: 999, background: mediaIndex === i ? 'rgba(29,29,31,0.75)' : 'rgba(29,29,31,0.22)'}} />)}
            </div>}
            </div>

            <div className="flex items-start" style={{padding: '8px 4px 0', gap: 8}}>
                {o.num > 0 && <span aria-label={`Outfit ${o.num}`} style={{flexShrink: 0, color: sub, fontSize: 12, fontWeight: 500, lineHeight: '21px', fontVariantNumeric: 'tabular-nums'}}>#{o.num}</span>}
                <div className="min-w-0 flex-1" style={{fontSize: 16, fontWeight: 600, lineHeight: '21px', letterSpacing: '-0.01em', color: ink, overflowWrap: 'anywhere'}}>
                    {pieces.map(p => p.short || p.name).join('  ·  ')}
                </div>
                {o.sc.length > 0 && <span className="flex shrink-0 items-center justify-end" style={{gap: 2, color: sub, fontSize: 14, lineHeight: '21px'}}>{o.sc.map((n: string) => <span key={n} role="img" title={n} aria-label={n} className="flex items-center justify-center" style={{minWidth: 44, minHeight: 21}}>{occIcon(n) || n}</span>)}</span>}
            </div>

            {layers.warm && (
                <Layer
                    title="Warm layer"
                    pieces={o.warmPieces}
                    gap="No warm layer yet"
                    folded={fold.warm}
                    onToggle={() => setFold(f => ({...f, warm: !f.warm}))}
                    dark={dark}
                    ink={ink}
                    sub={sub}
                />
            )}
            {layers.insul && (
                <Layer
                    title="Insulated layer"
                    pieces={o.insulPieces}
                    gap="No insulated layer yet"
                    folded={fold.insul}
                    onToggle={() => setFold(f => ({...f, insul: !f.insul}))}
                    dark={dark}
                    ink={ink}
                    sub={sub}
                />
            )}

            {[...o.pieces,...o.warmPieces,...o.insulPieces].some((p: Piece)=>p.ordered) && <div style={{fontSize:12,color:'#D97706',padding:'4px'}}>Includes ordered garment(s)</div>}
            {(o.updatedBy || canEdit || o.isLocked) && (
                <div className="relative flex items-center justify-between" style={{marginTop: 0, gap: 6, padding: '0 4px'}}>
                    {o.updatedBy ? (
                        <span title={`Updated by ${o.updatedBy}`} aria-label={`Updated by ${o.updatedBy}`} className="flex min-w-0 items-center" style={{gap: 6, minHeight: 44, color: sub, fontSize: 13, fontWeight: 500}}>
                            <span aria-hidden="true" className="flex shrink-0">{o.updatedBy.toLowerCase() === 'manual' ? <Icon name="person" size={17} /> : <Icon name="sparkles" size={17} />}</span>
                            <span className="truncate">{o.updatedBy}</span>
                        </span>
                    ) : <span />}
                    {canEdit ? (
                        <div className="flex shrink-0 items-center" style={{gap: 2}}>
                            {hasNote && (
                                <button aria-label={o.note ? 'Edit note' : 'Add a note'} title={o.note ? 'Edit note' : 'Add a note'} aria-expanded={mode === 'note'} disabled={saving || mode === 'down'} onClick={() => mode === 'note' ? close() : open('note')} className="flex items-center justify-center" style={iconBtn(mode === 'note' || !!o.note, ink)}>
                                    <Icon name="note" size={19} filled={!!o.note} />
                                </button>
                            )}
                            {rateable && (
                                <button aria-label="Not for me" title="Not for me" aria-expanded={mode === 'down'} disabled={saving || mode === 'note'} onClick={() => mode === 'down' ? close() : open('down')} className="flex items-center justify-center" style={iconBtn(mode === 'down', red)}>
                                    <Icon name="down" />
                                </button>
                            )}
                            {canOverride && !o.isLocked && (
                                <button aria-label="Edit outfit" title="Edit outfit" disabled={!!mode || saving} onClick={onEdit} className="flex items-center justify-center" style={iconBtn(false, '#8E44AD')}>
                                    <Icon name="edit" />
                                </button>
                            )}
                            {hasLock && (
                                <button aria-label={o.isLocked ? 'Unlock' : 'Lock as final'} title={o.isLocked ? 'Unlock' : 'Lock as final'} aria-pressed={o.isLocked} disabled={!!mode || saving} onClick={onLock} className="flex items-center justify-center" style={iconBtn(o.isLocked, blue)}>
                                    <Icon name={o.isLocked ? 'lock' : 'unlock'} filled={o.isLocked} />
                                </button>
                            )}
                        </div>
                    ) : o.isLocked ? <span title="Loved and frozen" aria-label="Locked" style={{color: blue}}><Icon name="lock" size={17} filled /></span> : null}
                </div>
            )}

            {mode && (
                <div className="flex flex-col" style={{marginTop: 4, gap: 8}}>
                    <textarea
                        autoFocus
                        value={text}
                        onChange={e => setText(e.target.value)}
                        placeholder={mode === 'down' ? "What's off about this look?" : 'Your note on this look'}
                        rows={3}
                        className="rounded-2xl"
                        style={{
                            padding: 12,
                            background: dark ? '#1C1C1E' : '#FFFFFF',
                            color: ink,
                            border: `1px solid ${dark ? '#3A3A3C' : '#E5E5EA'}`,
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
                                color: dark ? '#1D1D1F' : '#FFFFFF',
                                background: mode === 'down' ? red : ink,
                                opacity: saving ? 0.6 : 1,
                            }}
                            onClick={submit}
                        >
                            {mode === 'down' ? 'Save and hide look' : 'Save note'}
                        </button>
                        <button
                            className="rounded-full"
                            style={{height: 44, padding: '0 20px', fontSize: 15, fontWeight: 500, background: dark ? '#2C2C2E' : '#EEEDEA', color: ink}}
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
                        className="flex items-center justify-center text-center"
                        style={{
                            borderRadius: 20,
                            aspectRatio: '3 / 1',
                            padding: 16,
                            border: `1.5px dashed ${dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)'}`,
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
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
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
        <div className="flex min-h-0 w-full flex-1 items-center justify-center">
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
    const ink = dark ? '#F5F5F7' : '#1D1D1F';
    const sub = dark ? '#A1A1A6' : '#6E6E73';
    const bg = dark ? '#111113' : '#FAFAF8';
    const card = dark ? '#1C1C1E' : '#FFFFFF';
    const line = dark ? '#3A3A3C' : '#E5E5EA';
    const accent = '#8E44AD';
    const byId: Record<string, any> = {};
    pool.forEach((p: any) => (byId[p.id] = p));
    const groups = [
        {key: 'items', title: 'Pieces', hint: 'Tops, bottoms and shoes', types: ['Base', 'Dress Jacket', 'Shoes', '']},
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
                className="flex w-full items-center text-left"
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
                <div className="flex items-center" style={{gap: 8}}>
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
                <div className="mx-auto flex items-center justify-between px-4" style={{maxWidth: 440, height: 52}}>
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
            <div className="mx-auto flex flex-col px-4" style={{maxWidth: 440, gap: 28, paddingTop: 16, paddingBottom: 48}}>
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
                        <div className="flex items-baseline justify-between" style={{marginBottom: 8}}>
                            <div style={{fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: sub}}>{gr.title}</div>
                            <div style={{fontSize: 12, color: sub}}>{gr.hint}</div>
                        </div>
                        <div className="flex flex-col rounded-2xl" style={{background: card, border: `1px solid ${line}`, padding: '4px 12px'}}>
                            {sel[gr.key].map((id: string) => {
                                const p = byId[id];
                                return (
                                    <div key={id} className="flex items-center" style={{gap: 12, padding: '8px 0', borderBottom: `0.5px solid ${line}`}}>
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
                {err && <div style={{color: dark ? '#FF453A' : '#D70015', fontSize: 14}}>{err}</div>}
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

function money(price: string, cur: string) {
    if (!price) return '';
    if (/^[^\d.,\s]/.test(price)) return price; // already formatted, e.g. a currency field
    if (/[A-Z]{3}/.test(price)) return price.replace(/\s*\(sale, was ([^)]+)\)/, ' · was $1');
    const sym = cur === 'USD' || !cur ? '$' : cur === 'GBP' ? '£' : cur === 'EUR' ? '€' : `${cur} `;
    return `${sym}${price}`.replace(/\s*\(sale, was ([^)]+)\)/, ` · was ${sym}$1`);
}



function watchlistActive(status: string, legacy: string) {
    return status === 'Promoting' || status === 'Watchlisted' || (!['purchased','archived','passed','removed','bought','owned','moved','kept'].includes(status.toLowerCase()) && legacy !== 'Passed');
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
function watchlistVerdict(p: any, counts: any) {
    if (!counts.Locked) return {label:'No buy', explanation: counts.Rejected ? 'No approved outfits yet. Review or improve the rejected combinations before buying.' : 'No approved outfits yet. Lock a look you would actually wear before buying.'};
    if (p.recommendation === 'Buy') return {label:'Buy', explanation:p.reason || 'Agent assessment supports the purchase.'};
    return {label:'No buy', explanation:p.recommendation === 'No buy' ? (p.reason || 'Agent assessment does not yet support buying.') : 'Approved outfits exist; ask the agent to check size, price and other purchase constraints.'};
}
function purchaseSubstitution(groups: Record<string,string[]>, picks: string[], origins: string[], pickId: string, wardId: string, type: string) {
    const role = watchlistRole(type);
    if (!role || !picks.includes(pickId)) return null;
    return {...groups, [role]: Array.from(new Set([...(groups[role] || []), wardId])),
        'Shopping picks': picks.filter(id=>id!==pickId),
        'Watchlist origins': Array.from(new Set([...origins,...picks]))};
}
const idsOf=(r:any,f:any):string[] => f ? ((r.getCellValue(f)||[]) as any[]).map(l=>l.id || l) : [];
const purchaseSource=(r:any,wardrobe:any) => idsOf(r,fieldIn(wardrobe,'Watchlist source'));
const isAcquired=(r:any,wardrobe:any) => {
    const status=str(r,fieldIn(wardrobe,'Status'));
    return !status || status==='Kept' || (status==='Unconfirmed' && str(r,fieldIn(wardrobe,'Acquisition status'))==='Ordered');
};
async function waitForScoped(ctx:any,table:any,id:string,test:(r:any)=>boolean=()=>true) {
    for(let i=0;i<30;i++) {
        const current=latestFamily(ctx);
        const row=(current.records[table.name]||[]).find((r:any)=>r.id===id && owns(table,r,ctx.user.id));
        if(row && test(row)) return row;
        await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error('The latest saved record has not synced yet. Retry the move after refreshing.');
}
function findAcquired(ctx:any,wardrobe:any,pickId:string) {
    const rows=(latestFamily(ctx).records[wardrobe.name]||[]).filter((r:any)=>owns(wardrobe,r,ctx.user.id) && purchaseSource(r,wardrobe).includes(pickId));
    if(rows.length>1) throw new Error('Multiple wardrobe records match this watchlist item. Review them before moving.');
    if(rows[0] && !isAcquired(rows[0],wardrobe)) throw new Error('The linked wardrobe item is not eligible for transfer.');
    return rows[0] || null;
}
async function substitutePurchased(ctx:any,outfits:any,wardrobe:any,shop:any,lookId:string,pickId:string,wardId:string) {
    const current=latestFamily(ctx);
    const look=(current.records.Outfits||[]).find((r:any)=>r.id===lookId && owns(outfits,r,ctx.user.id));
    const pick=(current.records[shop.name]||[]).find((r:any)=>r.id===pickId && owns(shop,r,ctx.user.id));
    const ward=(current.records[wardrobe.name]||[]).find((r:any)=>r.id===wardId && owns(wardrobe,r,ctx.user.id));
    if(!look || !pick || !ward || !isAcquired(ward,wardrobe) || !purchaseSource(ward,wardrobe).includes(pickId)) throw new Error('Purchase links or ownership changed. Review before retrying.');
    if(!look.getCellValue(fieldIn(outfits,'Locked')) || look.getCellValue(fieldIn(outfits,'Reject')) || look.getCellValue(fieldIn(outfits,'Retired'))) return false;
    const groups=Object.fromEntries(['Wardrobe Items','Warm layer','Insulation'].map(n=>[n,idsOf(look,fieldIn(outfits,n))]));
    const plan=purchaseSubstitution(groups,idsOf(look,fieldIn(outfits,'Shopping picks')),idsOf(look,fieldIn(outfits,'Watchlist origins')),pickId,wardId,str(pick,fieldIn(shop,'Type')));
    if(!plan) return false;
    if(!fieldIn(outfits,'Watchlist origins')) throw new Error('Watchlist provenance field is missing.');
    const changes=Object.fromEntries(Object.entries(plan).map(([n,ids])=>[n,(ids as string[]).map(id=>({id}))]));
    const payload=scopedFields(current,outfits,changes,false); // narrow verified purchase exception, not a general locked edit
    if(!outfits.hasPermissionToUpdateRecords([{id:look.id,fields:payload}])) throw new Error('No permission to transfer this locked outfit.');
    await outfits.updateRecordAsync(look,payload);
    await waitForScoped(ctx,outfits,look.id,r=>!idsOf(r,fieldIn(outfits,'Shopping picks')).includes(pickId) && idsOf(r,fieldIn(outfits,'Watchlist origins')).includes(pickId) && idsOf(r,fieldIn(outfits,watchlistRole(str(pick,fieldIn(shop,'Type'))))).includes(wardId));
    return true;
}
async function moveWatchlistItem(ctx:any,shop:any,outfits:any,wardrobe:any,pickId:string,received:boolean) {
    let current=latestFamily(ctx);
    const pick=(current.records[shop.name]||[]).find((r:any)=>r.id===pickId && owns(shop,r,ctx.user.id));
    if(!pick || !watchlistActive(str(pick,fieldIn(shop,'Status')),str(pick,fieldIn(shop,'Decision')))) throw new Error('This item is no longer on your watchlist.');
    const sf=(n:string)=>fieldIn(shop,n), wf=(n:string)=>fieldIn(wardrobe,n);
    const type=str(pick,sf('Type'));
    if(!watchlistRole(type)) throw new Error('Set this item’s layer before moving it to your wardrobe.');
    if(!wf('Watchlist source') || !wf('Acquisition status') || !fieldIn(outfits,'Watchlist origins')) throw new Error('Watchlist purchase fields are not available.');
    let existing=findAcquired(ctx,wardrobe,pickId);
    if(!existing) {
        const exact=str(pick,sf('Product URL')), size=str(pick,sf('Size')), color=str(pick,sf('Color')), brand=str(pick,sf('Brand'));
        const candidates=(current.records[wardrobe.name]||[]).filter((r:any)=> owns(wardrobe,r,ctx.user.id) && (
            (exact && str(r,wf('Product URL'))===exact) || (r.name===pick.name && brand && str(r,wf('Brand'))===brand)
        ) && (!size || str(r,wf('Size'))===size) && (!color || str(r,wf('Color'))===color));
        if(candidates.length>1) throw new Error('More than one wardrobe item matches. Review the exact color and size first.');
        if(candidates.length===1) {
            const r=candidates[0];
            if(!isAcquired(r,wardrobe) || purchaseSource(r,wardrobe).length) throw new Error('A matching record is not eligible or is already linked to another purchase. Ask the agent to reconcile it.');
            existing=r;
        }
    }
    await scopedUpdate(ctx,shop,pick,{'Status':'Promoting'});
    let wardId:string;
    if(existing) {
        wardId=existing.id;
        const patch:any={};if(!purchaseSource(existing,wardrobe).includes(pickId)) patch['Watchlist source']=[{id:pickId}];
        if(received && str(existing,wf('Acquisition status'))==='Ordered'){patch['Acquisition status']={name:'Received'};patch.Status={name:'Kept'};patch['Status evidence']='Person confirmed receipt from watchlist';}
        if(!str(existing,wf('Notes')) && sf('Notes') && pick.getCellValueAsString(sf('Notes'))) patch.Notes=pick.getCellValueAsString(sf('Notes'));
        if(Object.keys(patch).length) await scopedUpdate(ctx,wardrobe,existing,patch);
    } else {
        const fields: any = {'Item':pick.name,'Watchlist source':[{id:pickId}],'Status':{name:received?'Kept':'Unconfirmed'},'Acquisition status':{name:received?'Received':'Ordered'},'Status evidence':received?'Person confirmed receipt from watchlist':'Person confirmed order from watchlist'};
        for(const name of ['Brand','Color','Size','Product URL','Short name','Collage crop','Collage cutout','Notes']) {const field=sf(name),v=field?(name==='Notes'?pick.getCellValueAsString(field):str(pick,field)):'';if(v && wf(name)) fields[name]=v;}
        for(const [from,to] of [['Type','Layer'],['Weather mode','Weather mode'],['Category','Category']]) {
            const value=str(pick,sf(from)), dest=wf(to);
            if(value && dest) {
                const choice=(dest.options?.choices || dest.config?.options?.choices || []).find((x:any)=>x.name.toLowerCase()===value.toLowerCase());
                if(choice) fields[to]={name:choice.name};
                else if(to==='Layer') fields[to]={name:value};
            }
        }
        const tagField=wf('Scenario preference'), tags=sf('Scenario preference');
        const allowed=(tagField?.options?.choices||tagField?.config?.options?.choices||[]).map((x:any)=>x.name);
        if(tags && allowed.length) fields['Scenario preference']=((pick.getCellValue(tags)||[]) as any[]).filter(x=>allowed.includes(x.name)).map(x=>({name:x.name}));
        const images=sf('Images')?pick.getCellValue(sf('Images'))||[]:[];
        if(images.length && wf('Photos')) fields.Photos=images.filter((a:any)=>a.url).map((a:any)=>({url:a.url,filename:a.filename}));
        // Listed price is not proof of actual amount paid; order email/agent or person can fill Price Paid.
        wardId=await scopedCreate(ctx,wardrobe,fields);
    }
    await waitForScoped(ctx,wardrobe,wardId,r=>purchaseSource(r,wardrobe).includes(pickId));
    current=latestFamily(ctx);
    const eligible=(current.records.Outfits||[]).filter((r:any)=>owns(outfits,r,ctx.user.id) && r.getCellValue(fieldIn(outfits,'Locked')) && !r.getCellValue(fieldIn(outfits,'Reject')) && !r.getCellValue(fieldIn(outfits,'Retired')) && idsOf(r,fieldIn(outfits,'Shopping picks')).includes(pickId)).map((r:any)=>r.id);
    let moved=0;
    for(const id of eligible) if(await substitutePurchased(ctx,outfits,wardrobe,shop,id,pickId,wardId)) moved++;
    current=latestFamily(ctx);
    if((current.records.Outfits||[]).some((r:any)=>r.getCellValue(fieldIn(outfits,'Locked'))&&!r.getCellValue(fieldIn(outfits,'Reject'))&&!r.getCellValue(fieldIn(outfits,'Retired'))&&idsOf(r,fieldIn(outfits,'Shopping picks')).includes(pickId))) throw new Error('A locked outfit still needs transfer. Retry the move.');
    await scopedUpdate(ctx,shop,pick,{'Status':'Purchased'});
    return moved;
}
function Shop({shop, outfits, wardrobe}: any) {
    const family=useContext(FamilyContext);
    const {colorScheme}=useColorScheme();
    const dark=colorScheme==='dark', ink=dark?'#F5F5F7':'#1D1D1F', sub=dark?'#A1A1A6':'#6E6E73', track=dark?'#2C2C2E':'#EEEDEA', pageBg=dark?'#111113':'#FAFAF8';
    const t={dark,ink,sub,track,pill:dark?'#48484A':'#FFFFFF',pageBg};
    const sf=(n:string)=>fieldIn(shop,n), of=(n:string)=>fieldIn(outfits,n), wf=(n:string)=>fieldIn(wardrobe,n);
    const pickRecords=useScopedRecords(shop), outfitRecords=useScopedRecords(outfits), wardrobeRecords=useScopedRecords(wardrobe);
    const [openId,setOpenId]=useState<string|null>(null), [adding,setAdding]=useState(false), [message,setMessage]=useState('');
    const wById:Record<string,Piece>={}, physicalById:Record<string,string>={};
    for(const r of wardrobeRecords){const from=purchaseSource(r,wardrobe);physicalById[r.id]=from.length===1?'p:'+from[0]:'w:'+r.id;}
    for(const r of wardrobeRecords) wById[r.id]={...toPiece(r,{photos:wf(F.wPhotos),category:wf(F.wCategory),crop:wf(F.wCrop),cutout:wf(F.wCutout),short:wf(F.wShort),mode:wf(F.wMode),type:wf('Layer')}),source:'Wardrobe',ordered:str(r,wf('Acquisition status'))==='Ordered' && str(r,wf('Status'))==='Unconfirmed'};
    const picks=pickRecords.map(r=>({record:r,piece:{...toPiece(r,{photos:sf(F.images),category:sf(F.category),crop:sf(F.crop),cutout:sf(F.cutout),short:sf(F.short),mode:sf(F.wmode),type:sf(F.type)}),source:'Watchlist' as const},type:str(r,sf(F.type)),brand:str(r,sf(F.brand)),color:str(r,sf('Color')),size:str(r,sf('Size')),category:str(r,sf(F.category)),price:money(str(r,sf(F.price)),str(r,sf(F.currency)))||str(r,sf('Legacy Price')),notes:sf('Notes')?r.getCellValueAsString(sf('Notes')):'',recommendation:str(r,sf('Recommendation')),reason:str(r,sf(F.reason)),url:str(r,sf(F.url)),status:str(r,sf('Status')),active:watchlistActive(str(r,sf('Status')),str(r,sf(F.decision)))}));
    const pById:Record<string,any>=Object.fromEntries(picks.map(p=>[p.record.id,p]));
    const looks=outfitRecords.filter(r=>idsOf(r,of(F.picks)).length || idsOf(r,of('Watchlist origins')).length).map(r=>{
        const pickIds=idsOf(r,of(F.picks)), origins=Array.from(new Set([...pickIds,...idsOf(r,of('Watchlist origins'))]));
        const pp=pickIds.map(id=>pById[id]).filter(Boolean);
        const fromW=(name:string)=>idsOf(r,of(name)).map(id=>wById[id]).filter(Boolean);
        const role=(name:string)=>pp.filter(p=>watchlistRole(p.type)===name).map(p=>p.piece);
        const pieces=[...fromW(F.items),...role(F.items)].sort((a,b)=>a.slot-b.slot);
        const warmPieces=[...fromW(F.warm),...role(F.warm)], insulPieces=[...fromW(F.insul),...role(F.insul)];
        const otherPieces=pp.filter(p=>!watchlistRole(p.type)).map(p=>p.piece);
        const occ=str(r,of(F.occasion));
        const compositionKey=JSON.stringify([pieces,warmPieces,insulPieces,otherPieces].map(group=>Array.from(new Set(group.map((p:Piece)=>p.source==='Watchlist'?'p:'+p.id:physicalById[p.id]||'w:'+p.id))).sort()));
        return {compositionKey,record:r,num:Number(r.getCellValue(of(F.num)))||0,sc:occ?[occ]:[],pickIds,origins,pieces,warmPieces,insulPieces,otherPieces,judgment:watchlistJudgment(!!r.getCellValue(of('Locked')),!!r.getCellValue(of(F.reject))),note:of('Reject reason')?r.getCellValueAsString(of('Reject reason')):'',retired:!!r.getCellValue(of(F.retired))};
    }).sort((a,b)=>a.num-b.num);
    const looksFor=(id:string)=>looks.filter(l=>l.origins.includes(id) && (!l.retired || l.judgment==='Rejected'||l.judgment==='Locked'));
    const saveLook=async(o:any,judgment:string,note:string)=>{
        const fields:any={};
        if(judgment!==o.judgment){fields.Locked=judgment==='Locked';if(o.judgment!=='Locked') fields.Reject=judgment==='Rejected';}
        if(note!==o.note) fields['Reject reason']=note;
        if(Object.keys(fields).length) await scopedUpdate(family,outfits,o.record,fields);
        if(judgment==='Locked' && judgment!==o.judgment){
            await waitForScoped(family,outfits,o.record.id,r=>!!r.getCellValue(of('Locked'))&&!r.getCellValue(of('Reject')));
            for(const id of o.pickIds){const p=pById[id];if(p?.status==='Purchased'||p?.status==='Promoting'){const w=findAcquired(family,wardrobe,id);if(w) await substitutePurchased(family,outfits,wardrobe,shop,o.record.id,id,w.id);}}
        }
    };
    const active=picks.filter(p=>p.active).map(p=>({p,ls:looksFor(p.record.id)})).sort((a,b)=>watchlistCounts(b.ls).Locked-watchlistCounts(a.ls).Locked || a.p.record.name.localeCompare(b.p.record.name));
    const open=openId?pById[openId]:null;
    const back=()=>{setOpenId(null);setAdding(false);};
    const shell={minHeight:'100vh',background:pageBg,color:ink,fontFamily:UI_FONT,fontSize:15} as any;
    const btn={minHeight:44,borderRadius:14,fontSize:14,fontWeight:600,padding:'8px 14px',background:track,color:ink,border:0};
    const canAdd=shop.hasPermissionToCreateRecords() && !!sf('Notes') && !!sf('Status');
    const saveNew=async(v:any,file:File|null)=>{
        if(!v.Product.trim())throw new Error('Enter the product name.');
        const current=latestFamily(family);
        const duplicate=(current.records[shop.name]||[]).find((r:any)=>owns(shop,r,family.user.id)&&watchlistActive(str(r,sf('Status')),str(r,sf('Decision')))&&((v['Product URL']&&str(r,sf('Product URL'))===v['Product URL'])||r.name.toLowerCase()===v.Product.trim().toLowerCase())&&str(r,sf('Size'))===v.Size&&str(r,sf('Color'))===v.Color);
        if(duplicate)throw new Error('This item is already on the watchlist.');
        const fields:any={Product:v.Product.trim(),Status:'Watchlisted'};
        for(const n of ['Brand','Category','Color','Size','Product URL','Notes']) if(v[n]&&sf(n))fields[n]=v[n];
        if(v.Price!==''&&sf('Price')){const n=Number(v.Price);if(!Number.isFinite(n)||n<0)throw new Error('Enter a valid price.');fields.Price=n;}
        if(v.Type&&sf('Type')) fields.Type={name:v.Type};
        if(v['Weather mode']&&sf('Weather mode')) fields['Weather mode']={name:v['Weather mode']};
        const id=await scopedCreate(family,shop,fields);
        if(file&&sf('Images')){if(!shop.hasPermissionToUploadAttachmentBlobs(id,sf('Images'))) {setMessage('Item saved; photo upload is not permitted.');return id;} try {await shop.uploadAttachmentBlobsToRecordAsync(id,sf('Images'),[{blob:file,filename:file.name}]);}catch{setMessage('Item saved, but photo upload failed. Add it to the existing item rather than creating a duplicate.');}}
        return id;
    };
    return <div style={shell} className="pb-12"><div className="mx-auto flex flex-col px-4" style={{maxWidth:440,gap:14,paddingTop:10}}>
        {message&&<div role="status" style={{background:track,padding:12,borderRadius:12}}>{message}<button style={{...btn,minHeight:30,marginLeft:8}} onClick={()=>setMessage('')}>Dismiss</button></div>}
        {adding?<WatchAdd t={t} onBack={back} onSave={async(v:any,file:File|null)=>{const id=await saveNew(v,file);setAdding(false);setOpenId(id);setMessage(prev=>prev||'Added to watchlist. Outfit suggestions will be built on the next agent watchlist run.');}} typeChoices={sf('Type')?.options?.choices||[{name:'Base'},{name:'Warm'},{name:'Insulation'},{name:'Shoes'}]}/>:
        open?<WatchDetail key={open.record.id} p={open} looks={looksFor(open.record.id)} t={t} onBack={back}
            canEdit={shop.hasPermissionToUpdateRecords()&&owns(shop,open.record,family.user.id)} canMove={wardrobe.hasPermissionToCreateRecords()&&outfits.hasPermissionToUpdateRecords()&&open.active}
            onSaveNote={async(note:string)=>scopedUpdate(family,shop,open.record,{'Notes':note})}
            onMove={async(received:boolean)=>{const n=await moveWatchlistItem(family,shop,outfits,wardrobe,open.record.id,received);setOpenId(null);setMessage('Moved to wardrobe. '+n+' locked outfit(s) updated; mixed looks remain in Shopping until all pieces are purchased.');}}
            onSaveLook={saveLook} canJudge={outfits.hasPermissionToUpdateRecords()}/>:
        <><div className="flex items-center justify-between"><span style={{fontSize:14,fontWeight:600}}>{active.length} watchlisted {active.length===1?'item':'items'}</span>{canAdd&&<button aria-label="Add watchlist item" style={{...btn,width:44,padding:0,borderRadius:999,background:ink,color:pageBg}} onClick={()=>setAdding(true)}><Icon name="plus" size={23}/></button>}</div>
        {active.map(({p,ls})=>{const n=watchlistCounts(ls), v=watchlistVerdict(p,n);return <button key={p.record.id} onClick={()=>setOpenId(p.record.id)} className="flex w-full items-center text-left" style={{gap:12,padding:10,borderRadius:20,background:dark?'#1C1C1E':'#FFFFFF',color:ink,border:0}}>
            <WatchTile p={p.piece} size={86}/><div className="flex-1 min-w-0"><div style={{fontWeight:650}}>{p.piece.short||p.record.name}</div><div style={{fontSize:13,color:sub}}>{p.price||'Price not recorded'}{p.status==='Promoting'?' · Move pending':''}</div><div style={{fontSize:13,marginTop:5,fontWeight:600,color:v.label==='Buy'?'#16A34A':sub}}>{v.label} · {n.Locked} locked · {n.Rejected} rejected · {n.Pending} pending</div></div><Icon name="chevron" size={18}/>
        </button>})}{!active.length&&<div style={{padding:'50px 12px',textAlign:'center',color:sub}}>Your watchlist is empty. Add a product or ask your stylist to find one.</div>}</>}
    </div></div>;
}
function WatchTile({p,size}:{p:Piece,size:number}) {return <div style={{width:size,height:size,borderRadius:18,overflow:'hidden',flexShrink:0,padding:size>150?20:8,background:SURFACE,display:'flex',alignItems:'stretch'}}><Cut p={p}/></div>;}
function WatchAdd({t,onBack,onSave,typeChoices}:any) {
    const [v,setV]=useState<any>({Product:'','Product URL':'',Brand:'',Category:'',Color:'',Size:'',Price:'',Type:'','Weather mode':'',Notes:''}),[photo,setPhoto]=useState<File|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
    const input={minHeight:44,borderRadius:12,padding:'10px 12px',background:t.track,color:t.ink,border:0,width:'100%'} as any;
    const set=(n:string,value:string)=>setV((prev:any)=>({...prev,[n]:value}));
    return <form className="flex flex-col" style={{gap:12}} onSubmit={async e=>{e.preventDefault();setSaving(true);setError('');try{await onSave(v,photo);}catch(e:any){setError(e.message||'Unable to save');}finally{setSaving(false);}}}>
        <button type="button" style={{textAlign:'left',minHeight:44,color:t.ink}} onClick={onBack}>‹ Watchlist</button><h2 style={{fontSize:24,fontWeight:700}}>Add to watchlist</h2>
        {['Product','Product URL','Brand','Category','Color','Size','Price'].map(n=><label key={n} style={{fontSize:13,color:t.sub}}>{n}<input style={input} required={n==='Product'} type={n==='Product URL'?'url':n==='Price'?'number':'text'} min={n==='Price'?0:undefined} step={n==='Price'?'0.01':undefined} value={v[n]} onChange={e=>set(n,e.target.value)}/></label>)}
        <label style={{fontSize:13,color:t.sub}}>Layer<select style={input} value={v.Type} onChange={e=>set('Type',e.target.value)}><option value="">Not sure yet</option>{typeChoices.map((x:any)=><option key={x.name}>{x.name}</option>)}</select></label>
        <label style={{fontSize:13,color:t.sub}}>Weather<select style={input} value={v['Weather mode']} onChange={e=>set('Weather mode',e.target.value)}><option value="">Not sure yet</option>{['All','Hot','Cold'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label style={{fontSize:13,color:t.sub}}>Your notes<textarea rows={3} style={input} value={v.Notes} onChange={e=>set('Notes',e.target.value)} placeholder="What you like or how you want to wear it"/></label>
        <label style={{fontSize:13,color:t.sub}}>Product photo<input type="file" accept="image/*" onChange={e=>setPhoto(e.target.files?.[0]||null)} style={input}/></label>
        {error&&<div role="alert" style={{color:'#DC2626'}}>{error}</div>}<button disabled={saving} type="submit" style={{...input,background:t.ink,color:t.pageBg,fontWeight:650}}>{saving?'Saving…':'Add item'}</button>
    </form>;
}
function WatchDetail({p,looks,t,onBack,canEdit,canMove,onSaveNote,onMove,onSaveLook,canJudge}:any) {
    const counts=watchlistCounts(looks),v=watchlistVerdict(p,counts);
    const [editing,setEditing]=useState(false),[note,setNote]=useState(p.notes),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState('All');
    const btn={minHeight:44,borderRadius:12,padding:'8px 12px',background:t.track,color:t.ink,border:0,fontWeight:600};
    const run=async(fn:()=>Promise<any>)=>{setBusy(true);setError('');try{await fn();}catch(e:any){setError(e?.message||'Unable to save. Retry after checking the record.');}finally{setBusy(false);}};
    return <>
        <button onClick={onBack} style={{textAlign:'left',minHeight:44,color:t.ink}}>‹ Watchlist</button>
        <div className="flex flex-col items-center" style={{gap:10}}><WatchTile p={p.piece} size={240}/><h2 style={{fontSize:24,lineHeight:1.2,fontWeight:700,textAlign:'center'}}>{p.record.name}</h2><div style={{color:t.sub,textAlign:'center'}}>{[p.brand,p.color,p.size,p.category,p.price].filter(Boolean).join(' · ')}</div>{p.url&&<a href={p.url} target="_blank" rel="noopener noreferrer" style={{color:'#3B82F6',fontWeight:600}}>View product</a>}</div>
        <div style={{background:t.track,borderRadius:16,padding:14}}><div className="flex items-center justify-between"><strong>Your notes</strong>{canEdit&&<button style={btn} onClick={()=>{setNote(p.notes);setEditing(!editing);}}> {editing?'Cancel':'Edit'}</button>}</div>
        {editing?<><textarea value={note} onChange={e=>setNote(e.target.value)} rows={3} style={{width:'100%',padding:10,borderRadius:8,background:t.pageBg,color:t.ink}}/><button disabled={busy} style={btn} onClick={()=>run(async()=>{await onSaveNote(note);setEditing(false);})}>Save note</button></>:<p style={{fontSize:14,color:t.sub,whiteSpace:'pre-wrap'}}>{p.notes||'No notes yet'}</p>}</div>
        <div style={{border:'1px solid '+t.track,borderRadius:16,padding:14,display:'flex',flexDirection:'column',gap:8}}><span style={{fontSize:13,color:t.sub,fontWeight:600}}>Recommendation</span><strong style={{fontSize:24,color:v.label==='Buy'?'#16A34A':t.ink}}>{v.label}</strong><p style={{fontSize:14,whiteSpace:'pre-wrap',color:t.sub}}>{v.explanation}</p>{p.reason&&v.explanation!==p.reason&&<p style={{fontSize:13,color:t.sub}}>Last agent assessment: {p.reason}</p>}
        <div className="grid grid-cols-3" style={{gap:6,textAlign:'center'}}>{[['Locked',counts.Locked,'#16A34A'],['Rejected',counts.Rejected,'#DC2626'],['Pending',counts.Pending,t.sub]].map(([label,n,color])=><div key={String(label)} style={{background:t.track,padding:8,borderRadius:10}}><div style={{fontSize:22,fontWeight:700,color:String(color)}}>{n}</div><div style={{fontSize:12}}>{label}</div></div>)}</div>{counts.conditional>0&&<div style={{fontSize:13,color:t.sub}}>{counts.conditional} locked look(s) still need other watchlist items.</div>}</div>
        {canEdit&&canMove&&<div>{!confirm?<button disabled={busy} style={{...btn,width:'100%'}} onClick={()=>setConfirm(true)}>{p.status==='Promoting'?'Resume wardrobe move':'Move to wardrobe'}</button>:<div style={{display:'flex',flexDirection:'column',gap:8,padding:12,borderRadius:14,background:t.track}}><strong>Confirm purchase</strong><p style={{fontSize:13,color:t.sub}}>Only locked outfits transfer. This does not place an order.</p><button disabled={busy} style={{...btn,background:t.pageBg}} onClick={()=>run(()=>onMove(false))}>I have ordered this</button><button disabled={busy} style={{...btn,background:t.pageBg}} onClick={()=>run(()=>onMove(true))}>I already own this</button><button disabled={busy} style={btn} onClick={()=>setConfirm(false)}>Cancel</button></div>}</div>}
        {error&&<div role="alert" style={{padding:10,borderRadius:10,color:'#DC2626',background:t.track}}>{error}</div>}
        <div className="flex items-center justify-between" style={{marginTop:12}}><h3 style={{fontSize:19,fontWeight:700}}>Outfits it enables</h3><select value={filter} onChange={e=>setFilter(e.target.value)} style={{...btn,minHeight:38}}>{['All','Locked','Rejected','Pending'].map(x=><option key={x}>{x}</option>)}</select></div>
        <div style={{display:'flex',flexDirection:'column',gap:18}}>{looks.filter((l:any)=>filter==='All'||l.judgment===filter).map((o:any)=><WatchLook key={o.record.id} o={o} t={t} canJudge={canJudge&&!o.retired&&o.pickIds.length>0} onSave={onSaveLook}/>)}</div>
        {!looks.length&&<p style={{textAlign:'center',color:t.sub,padding:18}}>No outfit suggestions yet.</p>}
    </>;
}
function WatchLook({o,t,canJudge,onSave}:any) {
    const [edit,setEdit]=useState(false),[note,setNote]=useState(o.note),[busy,setBusy]=useState(false),[error,setError]=useState('');
    const save=async(j:string,n:string)=>{setBusy(true);setError('');try{await onSave(o,j,n);setEdit(false);}catch(e:any){setError(e?.message||'Unable to save feedback.');}finally{setBusy(false);}};
    const groups=[['Base',o.pieces],['Warm layer',o.warmPieces],['Insulation',o.insulPieces],['Unclassified',o.otherPieces]];
    const btn={minHeight:44,padding:'8px 10px',borderRadius:10,border:0,color:t.ink,background:t.track,fontSize:13,fontWeight:600};
    return <article style={{borderRadius:20,padding:12,background:t.dark?'#1C1C1E':'#FFFFFF',display:'flex',flexDirection:'column',gap:10}}>
        <div className="flex items-center justify-between"><strong>#{o.num||'—'} · {o.sc.join(' · ')||'Outfit'}</strong><span style={{fontSize:12,fontWeight:700,color:o.judgment==='Locked'?'#16A34A':o.judgment==='Rejected'?'#DC2626':t.sub}}>{o.judgment}</span></div>
        {groups.map(([name,ps]:any)=>ps.length>0&&<div key={name}><div style={{fontSize:12,fontWeight:600,color:t.sub,marginBottom:6}}>{name}</div><div className="grid grid-cols-2" style={{gap:8}}>{ps.map((p:Piece)=><div key={p.id} style={{minWidth:0}}><div style={{position:'relative',aspectRatio:'1/1',background:SURFACE,borderRadius:12,padding:12,display:'flex'}}><Cut p={p}/><span style={{position:'absolute',top:5,left:5,borderRadius:6,background:p.source==='Watchlist'?'#2563EB':'#FFFFFF',color:p.source==='Watchlist'?'white':'#1D1D1F',fontSize:10,fontWeight:700,padding:'3px 6px'}}>{p.source==='Watchlist'?'Watchlist':p.ordered?'Wardrobe · Ordered':'Wardrobe'}</span></div><div style={{fontSize:12,marginTop:4,overflowWrap:'anywhere'}}>{p.short||p.name}</div></div>)}</div></div>)}
        {edit?<div><textarea style={{width:'100%',background:t.track,color:t.ink,borderRadius:10,padding:10}} rows={3} value={note} onChange={e=>setNote(e.target.value)}/><div className="flex" style={{gap:6}}><button disabled={busy} style={btn} onClick={()=>save(o.judgment,note)}>Save note</button><button style={btn} onClick={()=>setEdit(false)}>Cancel</button></div></div>:o.note?<p style={{whiteSpace:'pre-wrap',fontSize:13,color:t.sub}}>{o.note}</p>:null}
        {canJudge&&<div className="flex flex-wrap" style={{gap:6}}><button disabled={busy} aria-pressed={o.judgment==='Locked'} style={{...btn,color:o.judgment==='Locked'?'#16A34A':t.ink}} onClick={()=>save(o.judgment==='Locked'?'Pending':'Locked',o.note)}><Icon name={o.judgment==='Locked'?'unlock':'lock'} size={15}/> {o.judgment==='Locked'?'Unlock':'Lock'}</button><button disabled={busy||o.judgment==='Locked'} aria-pressed={o.judgment==='Rejected'} style={{...btn,color:o.judgment==='Rejected'?'#DC2626':t.ink}} onClick={()=>save(o.judgment==='Rejected'?'Pending':'Rejected',o.note)}><Icon name="down" size={15}/> {o.judgment==='Rejected'?'Undo reject':'Reject'}</button><button disabled={busy} style={btn} onClick={()=>{setNote(o.note);setEdit(!edit);}}><Icon name="note" size={15}/> Note</button></div>}
        {error&&<div role="alert" style={{color:'#DC2626',fontSize:13}}>{error}</div>}
    </article>;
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
const OTHER = '__other__';
const TYPE_ICON: Record<string, string> = {Base: '👕', Warm: '🧶', Insulation: '🧥', Shoes: '👟'};
const MODE_ICON: Record<string, string> = {All: '🌗', Hot: '☀️', Cold: '❄️'};
const KEEP_PLURAL = ['pants', 'shorts', 'jeans', 'trousers', 'sneakers', 'loafers', 'boots', 'shoes', 'derby shoes', 'chinos', 'joggers'];

const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());
function typeWord(cat: string) {
    const c = cat.trim().toLowerCase();
    if (!c) return '';
    if (c === 't-shirt' || c === 't-shirts' || c === 'tops') return 'Tee';
    if (KEEP_PLURAL.includes(c)) return titleCase(c.replace('derby shoes', 'derbies'));
    return titleCase(c.endsWith('s') ? c.slice(0, -1) : c);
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
    const [catOther, setCatOther] = useState(false);
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [more, setMore] = useState(false);
    const [saving, setSaving] = useState(false);
    const [done, setDone] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const catField = fld(AF.category);
    const terms = family.records.Terms || [];
    const taxonomy = (facet:string) => terms.filter((r:any)=>r.getCellValueAsString('Facet')===facet && !r.getCellValue('Retired')).map((r:any)=>r.getCellValueAsString('Term'));
    const allowedCategories = new Set([...taxonomy('Category'), ...records.map((r:any)=>catField?r.getCellValueAsString(catField):'').filter(Boolean)]);
    const catSelect = choices(catField).filter(v=>allowedCategories.has(v));
    const catOptions: string[] = useMemo(() => {
        if (catSelect.length) return catSelect;
        if (!catField) return [];
        const seen = new Map<string, string>();
        for (const r of records || []) {
            const s = (r.getCellValueAsString(catField) || '').trim();
            if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s);
        }
        return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
    }, [records, catField, catSelect.join('|')]);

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
    const ready = v.item.trim().length > 0 && !saving;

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
                if (norm(val) === norm((initial as any)[key])) continue;
                const c = cell(id, val);
                fields[id] = c !== undefined ? c : f.config.type === FieldType.MULTIPLE_SELECTS ? [] : null;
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
            setCatOther(false);
            pickFile(null);
            setMore(false);
        } catch (e: any) {
            setError(e?.message || 'Something went wrong.');
        } finally {
            setSaving(false);
        }
    };

    const pageBg = dark ? '#111113' : '#FAFAF8';
    const ink = dark ? '#F5F5F7' : '#1D1D1F';
    const sub = dark ? '#A1A1A6' : '#6E6E73';
    const track = dark ? '#2C2C2E' : '#EEEDEA';
    const pill = dark ? '#48484A' : '#FFFFFF';
    const card = dark ? '#1C1C1E' : '#FFFFFF';
    const line = dark ? '#3A3A3C' : '#E5E5EA';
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

    const selectValue = catOther ? OTHER : v.category;

    return (
        <div style={{minHeight: '100vh', background: pageBg, color: ink, fontFamily: UI_FONT, fontSize: 15, WebkitFontSmoothing: 'antialiased'}} className="pb-48">
            {onClose && !embedded && (
                <div className="sticky top-0 px-4 pb-2 pt-2" style={{zIndex: 20, background: dark ? 'rgba(17,17,19,0.86)' : 'rgba(250,250,248,0.86)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)'}}>
                    <div className="mx-auto flex items-center justify-between" style={{maxWidth: 440}}>
                        <button onClick={() => onClose(null)} className="flex items-center" style={{height: 40, gap: 2, color: dark ? '#0A84FF' : '#0066CC', fontSize: 16, fontWeight: 500, background: 'transparent', border: 'none', cursor: 'pointer', marginLeft: -6}}>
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
                                <button onClick={() => fileRef.current && fileRef.current.click()} className="rounded-full" style={{padding: '8px 14px', background: 'rgba(255,255,255,0.92)', color: '#1D1D1F', fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.12)'}}>
                                    {preview ? 'Change new photo' : 'Add photo'}
                                </button>
                                {slides[slide] && (
                                    <button onClick={() => removeSlide(slides[slide].id)} className="rounded-full" style={{padding: '8px 14px', background: 'rgba(255,255,255,0.92)', color: '#D70015', fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.12)'}}>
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
                        border: preview ? 'none' : `1.5px dashed ${dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.16)'}`,
                        cursor: 'pointer',
                        color: sub,
                    }}
                    aria-label={preview ? 'Change photo' : 'Add a photo'}
                >
                    {preview ? (
                        <>
                            <img src={preview} alt="" style={{width: '100%', height: '100%', objectFit: 'contain'}} />
                            <span className="absolute rounded-full" style={{bottom: 16, padding: '8px 14px', background: 'rgba(255,255,255,0.9)', color: '#1D1D1F', fontSize: 14, fontWeight: 600}}>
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
                                onChange={e => {
                                    const x = e.target.value;
                                    if (x === OTHER) {
                                        setCatOther(true);
                                        set('category', '');
                                    } else {
                                        setCatOther(false);
                                        set('category', x);
                                    }
                                }}
                                style={{...input, appearance: 'none', WebkitAppearance: 'none', paddingRight: 40, color: selectValue ? ink : sub, cursor: 'pointer'}}
                            >
                                <option value="">Choose a kind</option>
                                {catOptions.map(c => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                                {catField.config.type !== FieldType.SINGLE_SELECT && <option value={OTHER}>Other…</option>}
                            </select>
                            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={sub} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                                style={{position: 'absolute', right: 14, top: 15, pointerEvents: 'none'}} aria-hidden="true">
                                <path d="m6 9 6 6 6-6" />
                            </svg>
                        </div>
                        {catOther && (
                            <input autoFocus aria-label="Other kind" value={v.category} onChange={e => set('category', e.target.value)} placeholder="Type the kind, e.g. Overshirt" style={input} />
                        )}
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
                    <Row label="Status" hint="Kept and confirmed Ordered items appear in the wardrobe" t={t}>
                        <Chips items={choices(fld(AF.status)).map(c => ({key: c, label: c}))} value={v.status} onChange={(x: string) => set('status', x)} t={t} />
                    </Row>
                )}

                <button
                    onClick={() => setMore(m => !m)}
                    aria-expanded={more}
                    className="flex items-center justify-between"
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
                {error && <div style={{color: dark ? '#FF453A' : '#D70015', fontSize: 14}}>{error}</div>}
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
                        color: dark ? '#1D1D1F' : '#FFFFFF',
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
        </div>
    );
}

function Row({label, hint, t, children}: any) {
    return (
        <div className="flex flex-col" style={{gap: 8}}>
            <div className="flex items-baseline justify-between">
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
                            color: even ? t.ink : on ? (t.dark ? '#1D1D1F' : '#FFFFFF') : t.ink,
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
                <div className="pointer-events-none absolute flex justify-center" style={{left: 0, right: 0, bottom: 8, gap: 5}}>
                    {slides.map((x: any, i: number) => (
                        <span key={x.id} style={{width: 6, height: 6, borderRadius: 999, background: i === index ? 'rgba(29,29,31,0.75)' : 'rgba(29,29,31,0.2)'}} />
                    ))}
                </div>
            )}
        </div>
    );
}

const LAYER_ORDER = ['Base', 'Warm', 'Insulation', 'Shoes'];

function PieceCard({p, onOpen, t}: any) {
    const [i, setI] = useState(0);
    return (
        <article>
            <div onClick={onOpen} style={{cursor: 'pointer'}} role="button" aria-label={`View ${p.title}`}>
                {p.slides.length ? (
                    <Carousel slides={p.slides} radius={20} pad={12} bg={SURFACE} index={i} onIndex={setI} t={t} />
                ) : (
                    <div className="flex items-center justify-center text-center" style={{borderRadius: 20, aspectRatio: '1 / 1', border: `1.5px dashed ${t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.16)'}`, color: t.sub, fontSize: 13, padding: 12}}>
                        No photo yet
                    </div>
                )}
            </div>
            <button onClick={onOpen} className="flex w-full flex-col text-left" style={{padding: '8px 2px 0', background: 'transparent', border: 'none', cursor: 'pointer', color: t.ink, gap: 2}}>
                <span style={{fontSize: 14, fontWeight: 600, lineHeight: '19px', letterSpacing: '-0.01em', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'} as any}>{p.title}</span>
                <span className="truncate" style={{fontSize: 12, color: t.sub}}>
                    {[p.type, p.kind,p.ordered?'Ordered':''].filter(Boolean).join('  ·  ')}
                    {p.slides.length > 1 ? `  ·  ${p.slides.length} photos` : ''}
                </span>
                <span style={{color: t.ink, fontSize: 12, fontWeight: 600}}>{p.count} {p.count === 1 ? 'outfit' : 'outfits'}</span>
            </button>
        </article>
    );
}

function PieceDetail({table, record, piece, looks, occTerms, onClose, t}: any) {
    const [tab, setTab] = useState('Outfits');
    const [filter, setFilter] = useState('All');
    const {dark, ink, sub, track} = t;
    const groups: Record<string, any[]> = {};
    for (const look of looks) (groups[look.sc[0] || 'No occasion'] ||= []).push(look);
    const order = [...(occTerms?.active || []), ...Object.keys(groups)].filter((k, i, a) => a.indexOf(k) === i && groups[k]?.length);
    const active = order.includes(filter) ? filter : 'All';
    const change = (k: string) => {setTab(k); try { window.scrollTo(0, 0); } catch {} };
    return <div style={{background: dark ? '#111113' : '#FAFAF8', color: ink, minHeight: '100vh', fontFamily: UI_FONT}}>
        <header className="sticky top-0 px-4 py-2" style={{zIndex: 22, background: dark ? '#111113' : '#FAFAF8', borderBottom: '1px solid ' + track}}>
            <div className="mx-auto" style={{maxWidth: 440}}>
                <button onClick={() => onClose(null)} style={{minHeight: 40, color: dark ? '#0A84FF' : '#0066CC', fontSize: 15}}>‹ Wardrobe</button>
                <div className="flex items-center" style={{gap: 12, paddingBottom: 12}}>
                    {piece?.slides?.[0] && <img src={piece.slides[0].url} alt="" style={{width: 64, height: 64, borderRadius: 12, objectFit: 'contain', background: SURFACE}} />}
                    <div style={{minWidth: 0}}><div style={{fontSize: 17, fontWeight: 700}}>{piece?.title || record.name}</div><div style={{fontSize: 13, color: sub}}>{looks.length} active {looks.length === 1 ? 'outfit' : 'outfits'}</div><OwnerLine record={record} table={table}/></div>
                </div>
                <div role="tablist" className="flex" style={{gap: 6, background: track, padding: 4, borderRadius: 12}}>
                    {['Outfits', 'Edit'].map(k => <button key={k} role="tab" aria-selected={tab === k} onClick={() => change(k)} style={{flex: 1, minHeight: 40, borderRadius: 9, background: tab === k ? t.pill : 'transparent', color: ink, fontSize: 14, fontWeight: tab === k ? 700 : 500}}>{k}{k === 'Outfits' ? ' (' + looks.length + ')' : ''}</button>)}
                </div>
            </div>
        </header>
        {tab === 'Edit' ? <ItemForm table={table} record={record} onClose={onClose} embedded /> :
            <div className="mx-auto px-4 pt-4 pb-12" style={{maxWidth: 440}}>
                {looks.length ? <>
                    <div className="flex flex-wrap" aria-label="Filter by occasion" style={{gap: 6, marginBottom: 20}}>
                        {['All', ...order].map(k => <button key={k} aria-pressed={active === k} onClick={() => setFilter(k)} style={{padding: '0 12px', minHeight: 36, borderRadius: 18, background: active === k ? ink : track, color: active === k ? (dark ? '#111113' : '#fff') : ink, fontSize: 13}}>{k} · {k === 'All' ? looks.length : groups[k].length}</button>)}
                    </div>
                    {(active === 'All' ? order : [active]).map(k => <section key={k} style={{marginBottom: 28}}>
                        <h2 style={{fontSize: 17, fontWeight: 700, marginBottom: 14}}>{k} ({groups[k].length})</h2>
                        <div className="flex flex-col" style={{gap: 28}}>{groups[k].slice().sort((a,b) => a.num-b.num).map(o => <OutfitCard key={o.record.id} o={o} dark={dark} ink={ink} sub={sub} canEdit={false} layers={{warm: o.warmPieces.length > 0, insul: o.insulPieces.length > 0}} />)}</div>
                    </section>)}
                </> : <div style={{textAlign: 'center', padding: '36px 12px', color: sub}}>Not part of any active outfits yet.</div>}
            </div>}
    </div>;
}
function Wardrobe({table, deckProps, occTerms}: any) {
    const records = useScopedRecords(table);
    const outfitRecords = useScopedRecords(deckProps.outfits);
    const {rows} = liveLookRows(deckProps, outfitRecords, records, occTerms?.aliases || {});
    const usage = usageOf(rows);
    const {colorScheme} = useColorScheme();
    const dark = colorScheme === 'dark';
    const fld = (id: string) => fieldIn(table, id);
    const [open, setOpen] = useState<string | null>(null);
    const [cat, setCat] = useState('All');
    const [occ, setOcc] = useState('');
    const [weather, setWeather] = useState('');
    const [outfitCount, setOutfitCount] = useState('');
    const [query, setQuery] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);
    useEffect(() => {
        if (!msg) return;
        const id = setTimeout(() => setMsg(null), 4000);
        return () => clearTimeout(id);
    }, [msg]);

    const ink = dark ? '#F5F5F7' : '#1D1D1F';
    const sub = dark ? '#A1A1A6' : '#6E6E73';
    const t = {dark, ink, sub, track: dark ? '#2C2C2E' : '#EEEDEA', pill: dark ? '#48484A' : '#FFFFFF'};
    const str = (r: any, id: string) => (fld(id) ? r.getCellValueAsString(fld(id)).trim() : '');

    const pieces = (records || [])
        .filter((r: any) => {
            const st = str(r, AF.status);
            return !st || st === 'Kept' || (st === 'Unconfirmed' && str(r, 'Acquisition status') === 'Ordered');
        })
        .map((r: any) => {
            const atts: any[] = fld(AF.photos) ? r.getCellValue(fld(AF.photos)) || [] : [];
            return {
                r,
                id: r.id,
                count: (usage[r.id] || []).length,
                ordered: str(r, AF.status) === 'Unconfirmed' && str(r, 'Acquisition status') === 'Ordered',
                title: str(r, AF.short) || r.name,
                type: str(r, AF.type) || 'Base',
                kind: str(r, AF.category),
                ckey: str(r, AF.category).toLowerCase().replace(/\s+/g, ' '),
                occasions: (fld(AF.scenarios) ? ((r.getCellValue(fld(AF.scenarios)) || []) as any[]).map(c => occTerms?.aliases?.[c.name] || c.name) : []),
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
        if (rec) return <PieceDetail key={open} table={table} record={rec} piece={pieces.find((p: any) => p.id === open)} looks={usage[open] || []} occTerms={occTerms} onClose={close} t={t} />;
    }

    // Category filter: merge case and simple plurals (Shirt/Shirts, shoes/Shoes) for the chips only.
    const keys = new Set(pieces.map((p: any) => p.ckey));
    pieces.forEach((p: any) => {
        if (!p.ckey) p.ckey = '~other';
        else if (p.ckey.endsWith('s') && keys.has(p.ckey.slice(0, -1))) p.ckey = p.ckey.slice(0, -1);
    });
    const catMap: Record<string, {key: string; label: string; n: number}> = {};
    pieces.forEach((p: any) => {
        const k = p.ckey;
        if (!catMap[k]) catMap[k] = {key: k, label: k === '~other' ? 'No category' : k.charAt(0).toUpperCase() + k.slice(1), n: 0};
        catMap[k].n++;
    });
    const cats = [{key: 'All', label: 'All', n: pieces.length}].concat(Object.values(catMap).sort((a, b) => (a.key === '~other' ? 1 : b.key === '~other' ? -1 : b.n - a.n || a.label.localeCompare(b.label))));
    const active = cat === 'All' || catMap[cat] ? cat : 'All';
    const taggedOccasions: string[] = Array.from(new Set<string>(pieces.flatMap((p: any) => p.occasions)));
    const occasionOptions = [...(occTerms?.active || taggedOccasions)].filter((v: string, i: number, a: string[]) => a.indexOf(v) === i);
    const weatherOptions = Array.from(new Set<string>(['All', 'Hot', 'Cold', ...pieces.map((p: any) => p.weather)]));
    const counts = Array.from(new Set<number>([0, ...pieces.map((p: any) => p.count)])).sort((a, b) => a - b);
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = pieces.filter((p: any) =>
        (active === 'All' || p.ckey === active) &&
        (!occ || (occ === '~untagged' ? !p.occasions.length : p.occasions.includes(occ))) &&
        (!weather || p.weather === weather) &&
        (!outfitCount || p.count === Number(outfitCount)) &&
        terms.every(term => p.search.includes(term))
    );
    const filtering = active !== 'All' || !!occ || !!weather || !!outfitCount || !!query;
    const reset = () => {setCat('All'); setOcc(''); setWeather(''); setOutfitCount(''); setQuery('');};
    const canAdd = table.hasPermissionToCreateRecords();
    const filterStyle = (selected: boolean): React.CSSProperties => ({appearance: 'none', WebkitAppearance: 'none', minHeight: 44, minWidth: 0, width: '100%', borderRadius: 7, background: selected ? t.track : 'transparent', color: ink, border: 0, fontSize: 13, fontWeight: selected ? 600 : 500, padding: '0 17px 0 3px', cursor: 'pointer', textOverflow: 'ellipsis', colorScheme: dark ? 'dark' : 'light'});
    const filterChevron = <span aria-hidden="true" className="pointer-events-none absolute flex items-center" style={{right: 2, top: 0, bottom: 0, color: sub}}><Icon name="chevron" size={13} /></span>;

    return (
        <div style={{minHeight: '100vh', background: dark ? '#111113' : '#FAFAF8', color: ink, fontFamily: UI_FONT, fontSize: 15, WebkitFontSmoothing: 'antialiased'}} className="pb-12">
            <style>{'.wd-car::-webkit-scrollbar{display:none}.wd-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}@media(max-width:340px){.wd-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}'}</style>
            <div className="sticky top-0 px-4 pb-3 pt-3" style={{zIndex: 20, background: dark ? 'rgba(17,17,19,0.86)' : 'rgba(250,250,248,0.86)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)'}}>
                <div className="mx-auto flex flex-col" style={{maxWidth: 440}}>
                    <div className="flex items-center justify-between" style={{gap: 8, minHeight: 44}}>
                        <div className="flex items-center min-w-0" style={{gap: 8}}><span aria-live="polite" style={{fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap'}}>{shown.length} {shown.length === 1 ? 'piece' : 'pieces'}</span>{filtering && <button onClick={reset} style={{minHeight: 44, color: dark ? '#58A6FF' : '#0066CC', fontSize: 12, fontWeight: 600}}>Clear filters</button>}</div>
                        <div className="flex items-center" style={{gap: 12, flexShrink: 0}}>
                            <button aria-label={searchOpen ? "Close wardrobe search" : "Search wardrobe"} title="Search wardrobe" aria-expanded={searchOpen} onClick={() => {if (searchOpen) setQuery(''); setSearchOpen(!searchOpen);}} className="flex items-center justify-center" style={{width: 44, height: 44, border: 0, borderRadius: 12, background: searchOpen ? t.track : 'transparent', color: ink, cursor: 'pointer'}}><Icon name="search" size={22} /></button>
                            {canAdd && <><span aria-hidden="true" style={{height: 26, width: 1, background: dark ? '#404044' : '#DAD8D3'}} /><button aria-label="Add piece" title="Add piece" onClick={() => go('new')} className="flex items-center justify-center" style={{width: 44, height: 44, flexShrink: 0, background: dark ? '#F5F5F7' : '#000', color: dark ? '#111113' : '#FFF', border: 0, borderRadius: '50%', cursor: 'pointer'}}><Icon name="plus" size={24} /></button></>}
                        </div>
                    </div>
                    {searchOpen && <label className="flex min-w-0 items-center" style={{gap: 8, minHeight: 44, marginTop: 6, borderRadius: 12, padding: '0 10px', background: t.track, color: sub}}>
                        <Icon name="search" size={19} />
                        <input autoFocus type="search" aria-label="Search wardrobe" placeholder="Search wardrobe" value={query} onChange={e => setQuery(e.target.value)} style={{minWidth: 0, width: '100%', fontSize: 16, background: 'transparent', color: ink, border: 'none', padding: '8px 0'}} />
                    </label>}
                    <div className="wd-filters" role="group" aria-label="Wardrobe filters" style={{gap: 3, marginTop: 6, borderTop: '1px solid ' + (dark ? '#404044' : '#DAD8D3'), borderBottom: '1px solid ' + (dark ? '#404044' : '#DAD8D3')}}>
                        <div className="relative min-w-0"><select aria-label="Category" value={active} onChange={e => setCat(e.target.value)} style={filterStyle(active !== 'All')}>
                            {cats.map(c => <option key={c.key} value={c.key}>{c.key === 'All' ? 'Category' : c.label}</option>)}
                        </select>{filterChevron}</div>
                        <div className="relative min-w-0"><select aria-label="Occasion" value={occ} onChange={e => setOcc(e.target.value)} style={filterStyle(!!occ)}>
                            <option value="">Occasion</option>
                            {occasionOptions.map((k: string) => <option key={k} value={k}>{k}</option>)}
                            <option value="~untagged">Untagged</option>
                        </select>{filterChevron}</div>
                        <div className="relative min-w-0"><select aria-label="Weather" value={weather} onChange={e => setWeather(e.target.value)} style={filterStyle(!!weather)}>
                            <option value="">Weather</option>
                            {weatherOptions.map(k => <option key={k} value={k}>{k === 'All' ? 'All-season' : k}</option>)}
                        </select>{filterChevron}</div>
                        <div className="relative min-w-0"><select aria-label="Number of active outfits" value={outfitCount} onChange={e => setOutfitCount(e.target.value)} style={filterStyle(!!outfitCount)}>
                            <option value=""># Outfits</option>
                            {counts.map(n => <option key={n} value={String(n)}>{n} {n === 1 ? 'outfit' : 'outfits'}</option>)}
                        </select>{filterChevron}</div>
                    </div>
                </div>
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
                <div className="grid grid-cols-2" style={{columnGap: 12, rowGap: 24}}>
                    {shown.map((p: any) => (
                        <PieceCard key={p.id} p={p} onOpen={() => go(p.id)} t={t} />
                    ))}
                </div>
                {!shown.length && (
                    <div className="mt-16 flex flex-col items-center text-center">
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
    const occasion = fieldIn(table, 'Occasion'), status = fieldIn(table, 'Scenario status');
    const scenarioRecords = records.filter(r => occasion && status && ['Active','Planned'].includes(r.getCellValueAsString(status))).map(r => {const raw = r.getCellValueAsString(occasion); return {id:r.id,name:r.name,occ:props.occTerms?.aliases?.[raw] || raw};});
    return <Deck {...props} scenarioRecords={scenarioRecords} />;
}
function WardrobeWithTerms({terms, deckProps, table}: any) {
    const records = useScopedRecords(terms);
    return <Wardrobe table={table} deckProps={deckProps} occTerms={readOccasionTerms(terms, records)} />;
}


// v4: one current family member; scope at the data boundary, not at card rendering.
// Family-only visibility, NOT authorization / collaborator row-level security.
const FamilyContext = React.createContext<any>(null);
const SINGLE_OWNER = new Set(['Outfits', 'Rules', 'Budget Rules']);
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
    const ctx={records,ownedOutfits,user,names,latest,reserved,selected};
    latest.current=ctx;
    termIcons=readOccasionTerms(tables.terms,records.Terms).icons;
    return <FamilyContext.Provider value={ctx}>{invalid>0 && <div role="status" className="px-4 py-2 text-sm" style={{color:'#D97706'}}>{invalid} outfit record(s) hidden because ownership or links need review.</div>}<MemberApp tables={tables} tab={tab} setTab={setTab}/></FamilyContext.Provider>;
}

function App() {
    const base = useBase();
    const tables={users:tableIn(base,'Users'),outfits:tableIn(base,OUTFITS),wardrobe:tableIn(base,WARDROBE),shop:tableIn(base,SHOP_TABLE),terms:tableIn(base,TERMS),scenarioTable:tableIn(base,'Dressing Scenarios')};
    if (Object.values(tables).some(t=>!t) || Object.values(tables).filter(t=>t!==tables.users).some(t=>!fieldIn(t,'Users'))) return <div className="p-4 text-sm">Family wardrobe setup is incomplete.</div>;
    return <FamilyPicker tables={tables}/>;
}
function FamilyPicker({tables}:any) {
    const users=useRecords(tables.users);
    const {colorScheme}=useColorScheme();
    const dark=colorScheme==='dark';
    const bg=dark?'#111113':'#FAFAF8',ink=dark?'#F5F5F7':'#1D1D1F',line=dark?'#404044':'#DAD8D3';
    const keyField=fieldIn(tables.users,'User key'), activeField=fieldIn(tables.users,'Active');
    const mapped=users.map(r=>({id:r.id,name:r.name,key:keyField?r.getCellValueAsString(keyField):'',active:!!activeField&&!!r.getCellValue(activeField)}));
    const members=mapped.filter(u=>u.active&&u.key);
    const names=Object.fromEntries(mapped.map(u=>[u.id,u.name]));
    const storage='family.wardrobe.currentUser';
    const [id,setId]=useState(()=>{try{return window.localStorage.getItem(storage)||'';}catch{return '';}});
    const selected=useRef(id);
    const [tab,setTabRaw]=useState('outfits');
    const [open,setOpen]=useState(false);
    const member=members.find(u=>u.id===id);
    selected.current=member?.id||'';
    const choose=(v:string)=>{selected.current=v;setId(v);setOpen(false);try{window.localStorage.setItem(storage,v);window.scrollTo(0,0);}catch{}};
    const setTab=(k:string)=>{setTabRaw(k);setOpen(false);try{window.scrollTo(0,0);}catch{}};
    return <div style={{background:bg,color:ink,minHeight:'100vh',fontFamily:UI_FONT}}>
        <style>{'.family-main .sticky.top-0{top:56px}.family-main [role=dialog] .sticky.top-0{top:0}'}</style>
        <header style={{position:'sticky',top:0,zIndex:80,background:bg,borderBottom:'1px solid '+line,height:56}}>
            <div className="mx-auto flex items-center justify-between px-4" style={{maxWidth:440,height:56,gap:12}}>
                <span style={{fontSize:23,fontWeight:700,letterSpacing:'-.025em'}}>{tab==='wardrobe'?'Wardrobe':tab==='shop'?'Shopping':'Outfits'}</span>
                <div className="relative"><button aria-label="Choose family member" aria-haspopup="listbox" aria-expanded={open} onClick={()=>setOpen(!open)} className="flex items-center justify-between" style={{minHeight:40,gap:10,border:'1px solid '+line,borderRadius:12,padding:'0 12px',fontSize:14,fontWeight:600,color:ink,background:bg}}>{member?.name||'Choose member'}<Icon name="chevron" size={17}/></button>
                    {open&&<div role="listbox" aria-label="Family members" style={{position:'absolute',right:0,top:46,minWidth:160,background:dark?'#242426':'#FFF',border:'1px solid '+line,borderRadius:12,padding:4,boxShadow:'0 6px 20px rgba(0,0,0,.25)'}}>
                    {members.length?members.map(u=><button key={u.id} role="option" aria-selected={u.id===id} onClick={()=>choose(u.id)} className="flex items-center justify-between" style={{width:'100%',height:44,gap:12,borderRadius:8,padding:'0 10px',background:u.id===id?(dark?'#3A3A3C':'#EEEDEA'):'transparent',fontSize:14,color:ink}}>{u.name}{u.id===id&&<span>✓</span>}</button>):<div className="p-2 text-sm">No active members yet</div>}
                    </div>}
                </div>
            </div>
        </header>
        <div className="family-main">{member?<FamilyData key={member.id} tables={tables} user={member} names={names} selected={selected} tab={tab} setTab={setTab}/>:<div className="mx-auto px-4 py-10 text-center" style={{maxWidth:440}}>{members.length?'Choose a family member to see their wardrobe.':'No family member has been activated yet.'}</div>}</div>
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
        items: of('Wardrobe Items'),
        scenarios: of('Dressing Scenarios'),
        scenarioTable,
        personImage: of('On-person image'),
        personSignature: of('On-person image signature'),
        reject: of('Reject'),
        reason: of('Reject reason'),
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
    };
    const tabs = [
        {key: 'outfits', label: 'Outfits'},
        {key: 'wardrobe', label: 'Wardrobe'},
        {key: 'shop', label: 'Shopping'},
    ];
    const ink = dark ? '#F5F5F7' : '#1D1D1F';
    const sub = dark ? '#8E8E93' : '#8A8A8E';
    return (
        <div style={{background: dark ? '#111113' : '#FAFAF8', minHeight: '100vh'}}>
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
                <Shop shop={shop} outfits={outfits} wardrobe={wardrobe} />
            </div>
            <div style={{display: tab === 'wardrobe' ? 'block' : 'none', paddingBottom: TAB_H}}>
                {terms && fieldIn(terms, 'Term') && fieldIn(terms, 'Facet') ? <WardrobeWithTerms table={wardrobe} deckProps={deckProps} terms={terms} /> : <Wardrobe table={wardrobe} deckProps={deckProps} occTerms={null} />}
            </div>

            <nav
                aria-label="Pages"
                className="fixed left-0 right-0 flex justify-center"
                style={{
                    bottom: 0,
                    height: TAB_H,
                    zIndex: 60,
                    background: dark ? 'rgba(28,28,30,0.88)' : 'rgba(255,255,255,0.88)',
                    backdropFilter: 'blur(20px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
                    borderTop: `0.5px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'}`,
                    paddingBottom: 'env(safe-area-inset-bottom)',
                    fontFamily: UI_FONT,
                }}
            >
                <div className="flex w-full" style={{maxWidth: 440}}>
                    {tabs.map(x => {
                        const on = x.key === tab;
                        return (
                            <button
                                key={x.key}
                                onClick={() => setTab(x.key)}
                                aria-current={on ? 'page' : undefined}
                                className="flex flex-1 flex-col items-center justify-center"
                                style={{gap: 3, color: on ? ink : sub, background: 'transparent', border: 'none', cursor: 'pointer', minHeight: 44}}
                            >
                                <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 1.9 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    {TAB_ICONS[x.key]}
                                </svg>
                                <span style={{fontSize: 11, fontWeight: on ? 600 : 500, letterSpacing: '0.01em'}}>{x.label}</span>
                            </button>
                        );
                    })}
                </div>
            </nav>
        </div>
    );
}

initializeBlock({interface: () => <App />});
