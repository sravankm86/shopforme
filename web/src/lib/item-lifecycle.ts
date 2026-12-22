/** Statuses that take an item out of use. Retiring for any of them retires every outfit with the item. */
export const RETIRE_STATUSES = ['Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style'] as const;

export function isRetireStatus(status: string | null | undefined): boolean {
  return !!status && (RETIRE_STATUSES as readonly string[]).includes(status);
}

/** True when this change retires an item that wasn't retired before, so its outfits must retire too. */
export function retiresOutfits(previous: string | null | undefined, next: string | null | undefined): boolean {
  return isRetireStatus(next) && !isRetireStatus(previous);
}
