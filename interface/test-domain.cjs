// Verify interface/lib/domain.ts stays in lockstep with schema/postgres.sql ENUMs
// and interface/filters.tsx GARMENT_CATEGORIES.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const sql = fs.readFileSync(path.join(root, 'schema', 'postgres.sql'), 'utf8');
const domain = fs.readFileSync(path.join(__dirname, 'lib', 'domain.ts'), 'utf8');
const filters = fs.readFileSync(path.join(__dirname, 'filters.tsx'), 'utf8');

function extractSqlEnum(name) {
  const m = sql.match(new RegExp(`CREATE TYPE ${name} AS ENUM \\(([\\s\\S]*?)\\);`));
  assert(m, `Missing SQL enum ${name}`);
  return [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
}

function extractTsConst(source, name) {
  const m = source.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\](?: as const)?;`));
  assert(m, `Missing TS const ${name}`);
  return [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map(x => x[1]);
}

const pairs = [
  ['garment_category', 'GARMENT_CATEGORIES'],
  ['garment_layer', 'GARMENT_LAYERS'],
  ['weather_mode', 'WEATHER_MODES'],
  ['scenario_weather_band', 'SCENARIO_WEATHER_BANDS'],
  ['scenario_kind', 'SCENARIO_KINDS'],
  ['item_stage', 'ITEM_STAGES'],
  ['piece_status', 'PIECE_STATUSES'],
  ['watchlist_decision', 'WATCHLIST_DECISIONS'],
  ['watchlist_recommendation', 'WATCHLIST_RECOMMENDATIONS'],
  ['outfit_role', 'OUTFIT_ROLES'],
  ['rejection_reason', 'REJECTION_REASONS'],
  ['policy_kind', 'POLICY_KINDS'],
  ['policy_status', 'POLICY_STATUSES'],
  ['insight_status', 'INSIGHT_STATUSES'],
  ['activity_kind', 'ACTIVITY_KINDS'],
  ['activity_status', 'ACTIVITY_STATUSES'],
  ['media_entity_type', 'MEDIA_ENTITY_TYPES'],
];

for (const [sqlEnum, tsConst] of pairs) {
  assert.deepEqual(
    extractTsConst(domain, tsConst),
    extractSqlEnum(sqlEnum),
    `Mismatch between SQL ${sqlEnum} and domain.ts ${tsConst}`
  );
}

// Verify every SQL ENUM in postgres.sql is covered by the lockstep list
const allSqlEnums = [...sql.matchAll(/CREATE TYPE (\w+) AS ENUM/g)].map(m => m[1]);
assert.deepEqual(allSqlEnums.sort(), pairs.map(p => p[0]).sort(), 'Uncovered SQL ENUM in postgres.sql');

// Verify filters.tsx GARMENT_CATEGORIES matches canonical SQL enum too
const filterCats = [...filters.match(/GARMENT_CATEGORIES=\[(.*?)\]/)[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
assert.deepEqual(filterCats, extractSqlEnum('garment_category'));

// Verify 7-core-table architecture invariants in schema/postgres.sql
for (const pattern of [
  /ENABLE ROW LEVEL SECURITY/,
  /CREATE TABLE users/,
  /CREATE TABLE scenarios/,
  /CREATE TABLE items/,
  /CREATE TABLE outfits/,
  /CREATE TABLE outfit_items/,
  /CREATE VIEW v_outfits_classified/,
  /CREATE TABLE policies/,
  /CREATE TABLE insights/,
  /CREATE TABLE activity_log/,
  /CREATE TABLE media_assets/,
]) {
  assert.match(sql, pattern, `Missing expected DDL construct: ${pattern}`);
}

// Verify retired tables stay absent from schema/postgres.sql
for (const retired of ['CREATE TABLE terms', 'CREATE TABLE wardrobe_items', 'CREATE TABLE watchlist_items', 'CREATE TABLE config']) {
  assert(!sql.toLowerCase().includes(retired.toLowerCase()), `Unexpected retired table in postgres.sql: ${retired}`);
}

// Verify Drizzle schema (web/src/db/schema.ts) declares all 17 pgEnums matching postgres.sql
const drizzlePath = path.join(root, 'web', 'src', 'db', 'schema.ts');
if (fs.existsSync(drizzlePath)) {
  const drizzle = fs.readFileSync(drizzlePath, 'utf8');
  const drizzleEnums = [...drizzle.matchAll(/pgEnum\('(\w+)'/g)].map(m => m[1]).sort();
  assert.deepEqual(drizzleEnums, allSqlEnums.sort(), 'Drizzle pgEnum mismatch vs schema/postgres.sql');
}

console.log(`Domain contract check passed: all ${pairs.length} SQL ENUMs and 7-core-table invariants match interface/lib/domain.ts, filters.tsx, and web/src/db/schema.ts.`);
