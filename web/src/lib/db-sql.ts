import { sql, type SQL } from 'drizzle-orm';

/**
 * Builds a proper PostgreSQL UUID array expression for `ANY(...)` clauses.
 * Avoids Drizzle expanding a JS array inside `sql\`ANY(${ids}::uuid[])\`` into a
 * tuple `ANY(($1, $2)::uuid[])`, which PostgreSQL rejects.
 */
export function uuidArraySql(ids: readonly string[]): SQL {
  if (!ids.length) {
    return sql`ARRAY[]::uuid[]`;
  }
  return sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]`;
}

export function userIdAnySql(memberIds: readonly string[]): SQL {
  return sql`user_id = ANY(${uuidArraySql(memberIds)})`;
}
