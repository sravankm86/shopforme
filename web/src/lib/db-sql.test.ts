import assert from 'node:assert/strict';
import test from 'node:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import { userIdAnySql, uuidArraySql } from './db-sql.ts';

const dialect = new PgDialect();

test('uuidArraySql renders real Postgres ARRAY[...] instead of tuple cast', () => {
  const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  const q = dialect.sqlToQuery(userIdAnySql(ids));
  assert.match(q.sql, /user_id = ANY\(ARRAY\[/);
  assert.match(q.sql, /\$1::uuid, \$2::uuid/);
  assert.doesNotMatch(q.sql, /ANY\(\(\$1/);
  assert.deepEqual(q.params, ids);
});

test('uuidArraySql handles empty array safely', () => {
  const q = dialect.sqlToQuery(uuidArraySql([]));
  assert.equal(q.sql, 'ARRAY[]::uuid[]');
  assert.deepEqual(q.params, []);
});
