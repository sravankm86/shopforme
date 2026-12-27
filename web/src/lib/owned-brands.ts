import { and, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { itemOwners, items, users } from '@/db/schema';
import { withOwnedBrands } from './brand-rules';

// Dec 27 (his words): "Whenever an item is added to wardrobe, it automatically adds the brand and corresponding
// preferences". Called when an item becomes owned (added, or moved from Shop). No AI call. Never fails the caller.

export async function noteOwnedBrands(householdId: string, userId: string | null | undefined, owned: { brand: string; category: string }[]) {
  if (!userId || !owned.some((o) => o.brand.trim())) return false;
  try {
    const db = getDb();
    const [u] = await db.select({ brands: users.brands }).from(users).where(and(eq(users.id, userId), eq(users.householdId, householdId)));
    if (!u) return false;
    const next = withOwnedBrands(u.brands, owned);
    if (next === u.brands || JSON.stringify(next) === JSON.stringify(u.brands)) return false;
    await db.update(users).set({ brands: next as typeof u.brands }).where(eq(users.id, userId));
    return true;
  } catch { return false; }
}

/** Mark every brand from what this profile owns today (his one-time ask), keeping every brand to avoid as it is. */
export async function brandsFromWardrobe(householdId: string, userId: string) {
  const db = getDb();
  const rows = await db.select({ brand: items.brandName, category: items.category }).from(items).where(and(
    eq(items.householdId, householdId), eq(items.stage, 'owned'), eq(items.isRejected, false),
    or(eq(items.userId, userId), inArray(items.id, db.select({ id: itemOwners.itemId }).from(itemOwners).where(eq(itemOwners.userId, userId)))),
  ));
  const [u] = await db.select({ brands: users.brands }).from(users).where(and(eq(users.id, userId), eq(users.householdId, householdId)));
  const before = Array.isArray(u?.brands) ? u.brands.length : 0;
  const changed = await noteOwnedBrands(householdId, userId, rows.map((r) => ({ brand: r.brand ?? '', category: r.category })));
  const [after] = await db.select({ brands: users.brands }).from(users).where(eq(users.id, userId));
  return { changed, items: rows.length, brandsBefore: before, brandsAfter: Array.isArray(after?.brands) ? after.brands.length : 0 };
}
