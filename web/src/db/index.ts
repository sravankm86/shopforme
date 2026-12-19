import { Pool } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

let _pool: Pool | null = null;

function getPool(): Pool {
  if (!_pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not configured.');
    _pool = new Pool({ connectionString: url });
  }
  return _pool;
}

export function getDb(): NeonDatabase<typeof schema> {
  return drizzle(getPool(), { schema });
}

/**
 * Execute queries inside a single transaction with PostgreSQL RLS session GUCs
 * pinned to the resolved household + active profile. Prevents cross-tenant leaks
 * even if a downstream query omits a WHERE clause.
 */
export async function withTenantContext<T>(
  householdId: string,
  userId: string,
  fn: (tx: Parameters<Parameters<NeonDatabase<typeof schema>['transaction']>[0]>[0]) => Promise<T>,
): Promise<T> {
  const db = getDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.household_id', ${householdId}, true)`);
    await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}
