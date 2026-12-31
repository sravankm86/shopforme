// Shared Airtable field-access and multi-user scoping helpers.
// @ts-nocheck
export const STORE = 'family.wardrobe.currentUser';

export function tableIn(base, name) {
    try { return base.getTableByNameIfExists(name); } catch { return null; }
}
export function fieldIn(table, name) {
    return table?.getFieldByNameIfExists(name) || null;
}
export function str(r, f) {
    return f ? String(r.getCellValueAsString(f) || '').trim() : '';
}
export function val(r, f) {
    return f ? r.getCellValue(f) : null;
}
export function owners(table, r) {
    const f = fieldIn(table, 'Users');
    const v = f ? r.getCellValue(f) : [];
    return Array.isArray(v) ? v.map(x => x.id || x) : [];
}
export function mine(table, r, id, sole = false) {
    const ids = owners(table, r);
    return sole ? ids.length === 1 && ids[0] === id : !ids.length || ids.includes(id);
}
export function scopedKey(key, name) {
    return JSON.stringify([[key], name]);
}
