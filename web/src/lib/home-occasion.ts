/** Dec 31: one test for a home occasion. Home looks have no shoes and no warm layer, and get no automatic try-on.
 *  It used to be checked three ways; an occasion named "At home" (short name at-home) failed the strictest one, so Generate
 *  asked for shoes there. */
export function isHomeOccasion(o: { slug?: string | null; name?: string | null } | string | null | undefined): boolean {
  const vals = typeof o === 'string' ? [o] : [o?.slug ?? '', o?.name ?? ''];
  return vals.some((v) => /^(at[\s_-]*)?home$/.test(String(v ?? '').trim().toLowerCase()));
}
