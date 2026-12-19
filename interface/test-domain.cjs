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
  ['piece_status', 'PIECE_STATUSES'],
  ['acquisition_status', 'ACQUISITION_STATUSES'],
  ['watchlist_status', 'WATCHLIST_STATUSES'],
  ['watchlist_decision', 'WATCHLIST_DECISIONS'],
  ['watchlist_recommendation', 'WATCHLIST_RECOMMENDATIONS'],
  ['outfit_piece_role', 'OUTFIT_PIECE_ROLES'],
  ['rejection_reason', 'REJECTION_REASONS'],
  ['rule_kind', 'RULE_KINDS'],
  ['rule_status', 'RULE_STATUSES'],
  ['insight_status', 'INSIGHT_STATUSES'],
];

for (const [sqlEnum, tsConst] of pairs) {
  assert.deepEqual(
    extractTsConst(domain, tsConst),
    extractSqlEnum(sqlEnum),
    `Mismatch between SQL ${sqlEnum} and domain.ts ${tsConst}`
  );
}

// Verify filters.tsx GARMENT_CATEGORIES matches canonical SQL enum too
const filterCats = [...filters.match(/GARMENT_CATEGORIES=\[(.*?)\]/)[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
assert.deepEqual(filterCats, extractSqlEnum('garment_category'));

// Verify schema/postgres.sql has RLS enabled and agent_runs table
assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
assert.match(sql, /CREATE TABLE agent_runs/);
assert.match(sql, /CREATE TABLE outfit_pieces/);
assert.match(sql, /CREATE TABLE media_assets/);

console.log(`Domain contract check passed: ${pairs.length} SQL ENUMs match interface/lib/domain.ts and filters.tsx.`);
