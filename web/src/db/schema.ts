import {
  boolean,
  char,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Exact 1:1 mirror of schema/postgres.sql (17 ENUMs + 7 core tables + media_assets)

export const garmentCategoryEnum = pgEnum('garment_category', [
  'Shirts', 'Sweaters', 'Pants', 'Shorts', 'Outerwear',
  'One-pieces', 'Sets', 'Shoes', 'Accessories',
]);
export const garmentLayerEnum = pgEnum('garment_layer', [
  'Base', 'Shoes', 'Dress Jacket', 'Warm', 'Insulation',
]);
export const weatherModeEnum = pgEnum('weather_mode', ['Hot', 'Cold', 'All']);
export const scenarioWeatherBandEnum = pgEnum('scenario_weather_band', ['Hot', 'Cold', 'Both']);
export const scenarioKindEnum = pgEnum('scenario_kind', ['Standing', 'Trip', 'One-off']);
export const itemStageEnum = pgEnum('item_stage', ['watchlist', 'ordered', 'owned', 'archived']);
export const pieceStatusEnum = pgEnum('piece_status', [
  'Unconfirmed', 'Kept', 'Return started', 'Returned',
  'Worn out', 'Outgrown', 'Passed on', 'Out of style',
]);
export const watchlistDecisionEnum = pgEnum('watchlist_decision', ['Liked', 'Passed']);
export const outfitRoleEnum = pgEnum('outfit_role', ['base', 'warm', 'insulation']);
export const rejectionReasonEnum = pgEnum('rejection_reason', [
  'Fit', 'Fabric', 'Color', 'Style', 'Matching', 'Other',
]);
export const policyKindEnum = pgEnum('policy_kind', ['must', 'limit', 'preference']);
export const policyStatusEnum = pgEnum('policy_status', ['active', 'proposed', 'superseded', 'retired']);
export const activityKindEnum = pgEnum('activity_kind', ['decision', 'question', 'agent_run']);
export const activityStatusEnum = pgEnum('activity_status', [
  'logged', 'open', 'answered', 'dismissed', 'queued', 'running', 'succeeded', 'partial', 'failed',
]);
export const mediaEntityTypeEnum = pgEnum('media_entity_type', ['user_reference', 'item', 'outfit_tryon', 'inspiration']);

export const households = pgTable('households', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  airtableBaseId: text('airtable_base_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userKey: text('user_key').notNull(),
  displayName: text('display_name').notNull(),
  externalAuthId: text('external_auth_id').unique(),
  isActive: boolean('is_active').default(true).notNull(),
  defaultCurrency: char('default_currency', { length: 3 }).default('USD').notNull(),
  repeatCapOverall: integer('repeat_cap_overall').default(5).notNull(),
  repeatExemptCats: garmentCategoryEnum('repeat_exempt_cats').array().default(['Shoes']).notNull(),
  tryonMode: text('tryon_mode').default('off').notNull(),
  // Dec 30: Compare models and blind grading are removed; this column and tryon_grading_sets stay until he OKs dropping them.
  aiCompareEnabled: boolean('ai_compare_enabled').default(false).notNull(),
  homeLocation: text('home_location').default('').notNull(),
  sizes: jsonb('sizes').default([]).notNull(),
  brands: jsonb('brands').default([]).notNull(),
  budgetRules: jsonb('budget_rules').default([]).notNull(),
  profile: jsonb('profile').default({}).notNull(),
  airtableId: text('airtable_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex('uq_users_household_key').on(t.householdId, t.userKey)]);

export const scenarios = pgTable('scenarios', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  icon: text('icon').default('').notNull(),
  brief: text('brief').default('').notNull(),
  kind: scenarioKindEnum('kind').default('Standing').notNull(),
  weatherBand: scenarioWeatherBandEnum('weather_band').default('Both').notNull(),
  targetOutfits: integer('target_outfits').default(15).notNull(),
  repeatCap: integer('repeat_cap').default(3).notNull(),
  sortOrder: integer('sort_order').default(100).notNull(),
  startDate: date('start_date'),
  endDate: date('end_date'),
  location: text('location'),
  isActive: boolean('is_active').default(true).notNull(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  mapsToId: uuid('maps_to_id'),
  airtableId: text('airtable_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const items = pgTable('items', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  stage: itemStageEnum('stage').default('owned').notNull(),
  status: pieceStatusEnum('status').default('Kept').notNull(),
  wasWatchlisted: boolean('was_watchlisted').default(false).notNull(),
  brandName: text('brand_name').default('').notNull(),
  name: text('name').notNull(),
  shortName: text('short_name').default('').notNull(),
  category: garmentCategoryEnum('category').notNull(),
  layer: garmentLayerEnum('layer').notNull(),
  color: text('color').default('').notNull(),
  sizeLabel: text('size_label').default('').notNull(),
  weatherMode: weatherModeEnum('weather_mode').default('All').notNull(),
  priceCents: integer('price_cents'),
  originalPriceCents: integer('original_price_cents'),
  // Dec 30: the price when a Shop item was kept; the daily price check compares against it.
  keptPriceCents: integer('kept_price_cents'),
  currency: char('currency', { length: 3 }).default('USD').notNull(),
  purchasedOn: date('purchased_on'),
  productUrl: text('product_url'),
  orderRef: text('order_ref'),
  sku: text('sku'),
  decision: watchlistDecisionEnum('decision'),
  reason: text('reason').default('').notNull(),
  decidedOn: date('decided_on'),
  lastCheckedOn: date('last_checked_on'),
  // Jan 1 (audit step 3): one state per item, kept in step with the older fields by a database trigger
  // (schema/migrations/item_outfit_state.sql) until those are dropped. Read it with itemState().
  state: text('state').$type<'new' | 'kept' | 'owned' | 'found' | 'removed'>().default('owned').notNull(),
  stateReason: text('state_reason').default('').notNull(),
  isRejected: boolean('is_rejected').default(false).notNull(),
  rejectReason: text('reject_reason').default('').notNull(),
  rejectionReasons: rejectionReasonEnum('rejection_reasons').array().default([]).notNull(),
  notes: text('notes').default('').notNull(),
  styleTags: jsonb('style_tags'),
  collageCrop: text('collage_crop'),
  collageCutoutUrl: text('collage_cutout_url'),
  airtableWardrobeId: text('airtable_wardrobe_id').unique(),
  airtableWatchlistId: text('airtable_watchlist_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const itemOwners = pgTable('item_owners', {
  itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.itemId, t.userId] })]);

export const itemScenarios = pgTable('item_scenarios', {
  itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'cascade' }),
  scenarioId: uuid('scenario_id').notNull().references(() => scenarios.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.itemId, t.scenarioId] })]);

export const outfits = pgTable('outfits', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  scenarioId: uuid('scenario_id').notNull().references(() => scenarios.id, { onDelete: 'restrict' }),
  outfitNumber: integer('outfit_number').notNull(),
  name: text('name').default('').notNull(),
  isLocked: boolean('is_locked').default(false).notNull(),
  isRejected: boolean('is_rejected').default(false).notNull(),
  rejectReason: text('reject_reason').default('').notNull(),
  notes: text('notes').default('').notNull(),
  rejectionReasons: rejectionReasonEnum('rejection_reasons').array().default([]).notNull(),
  isRetired: boolean('is_retired').default(false).notNull(),
  // Jan 1 (audit step 3): one state per outfit (and who hid it), kept in step by a database trigger. Read it with outfitState().
  state: text('state').$type<'new' | 'kept' | 'hidden'>().default('new').notNull(),
  hiddenBy: text('hidden_by').$type<'you' | 'app'>(),
  tryonSignature: text('tryon_signature'),
  tryonGeneratedBy: text('tryon_generated_by'),
  lastUpdatedBy: text('last_updated_by').default('').notNull(),
  airtableId: text('airtable_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex('uq_outfits_user_number').on(t.userId, t.outfitNumber)]);

export const outfitItems = pgTable('outfit_items', {
  outfitId: uuid('outfit_id').notNull().references(() => outfits.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'restrict' }),
  role: outfitRoleEnum('role').notNull(),
}, (t) => [primaryKey({ columns: [t.outfitId, t.role, t.itemId] })]);

export const policies = pgTable('policies', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: policyKindEnum('kind').notNull(),
  status: policyStatusEnum('status').default('active').notNull(),
  scope: text('scope').default('styling').notNull(),
  title: text('title').default('').notNull(),
  statement: text('statement').notNull(),
  scenarioId: uuid('scenario_id').references(() => scenarios.id, { onDelete: 'set null' }),
  categories: garmentCategoryEnum('categories').array().default([]).notNull(),
  weatherBand: weatherModeEnum('weather_band'),
  params: jsonb('params').default({}).notNull(),
  sourceQuote: text('source_quote').default('').notNull(),
  sourceKey: text('source_key').default('').notNull(),
  supersedesPolicyId: uuid('supersedes_policy_id'),
  airtableId: text('airtable_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const activityLog = pgTable('activity_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: activityKindEnum('kind').notNull(),
  status: activityStatusEnum('status').default('logged').notNull(),
  title: text('title').default('').notNull(),
  body: text('body').default('').notNull(),
  answerText: text('answer_text'),
  jobName: text('job_name'),
  triggerSource: text('trigger_source'),
  modelName: text('model_name'),
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  outfitId: uuid('outfit_id').references(() => outfits.id, { onDelete: 'set null' }),
  policyId: uuid('policy_id').references(() => policies.id, { onDelete: 'set null' }),
  payload: jsonb('payload').default({}).notNull(),
  inputTokens: integer('input_tokens').default(0).notNull(),
  outputTokens: integer('output_tokens').default(0).notNull(),
  airtableId: text('airtable_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

export const mediaAssets = pgTable('media_assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  entityType: mediaEntityTypeEnum('entity_type').notNull(),
  entityId: uuid('entity_id').notNull(),
  storageUrl: text('storage_url').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  mimeType: text('mime_type').default('image/jpeg').notNull(),
  width: integer('width'),
  height: integer('height'),
  sortOrder: integer('sort_order').default(0).notNull(),
  isPrimary: boolean('is_primary').default(false).notNull(),
  isGenerated: boolean('is_generated').default(false).notNull(),
  airtableAttachmentId: text('airtable_attachment_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// =============================================================================
// AI Telemetry & Production Quality Metrics (append-only, RLS-scoped)
// =============================================================================

export const aiRuns = pgTable('ai_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  job: text('job').notNull(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  trigger: text('trigger').notNull(), // 'auto' | 'user' | 'retry'
  model: text('model').notNull(),
  promptVersion: text('prompt_version').notNull(),
  inputTokens: integer('input_tokens').default(0).notNull(),
  outputTokens: integer('output_tokens').default(0).notNull(),
  thinkingTokens: integer('thinking_tokens').default(0).notNull(),
  cachedTokens: integer('cached_tokens').default(0).notNull(),
  toolTokens: integer('tool_tokens').default(0).notNull(),
  searchQueries: integer('search_queries').default(0).notNull(),
  costUsd: text('cost_usd').default('0').notNull(), // mapped to numeric(12,6)
  latencyMs: integer('latency_ms').default(0).notNull(),
  status: text('status').notNull(), // 'ok' | 'failed' | 'no_output'
  error: text('error'),
  parentOutputId: uuid('parent_output_id'),
  inputSnapshot: jsonb('input_snapshot'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const aiOutputs = pgTable('ai_outputs', {
  id: uuid('id').defaultRandom().primaryKey(),
  runId: uuid('run_id').references(() => aiRuns.id, { onDelete: 'set null' }),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  job: text('job').notNull(),
  kind: text('kind').notNull(), // 'intake_field' | 'look' | 'judgment' | 'pick' | 'tryon_image'
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  outfitId: uuid('outfit_id').references(() => outfits.id, { onDelete: 'set null' }),
  anchorItemId: uuid('anchor_item_id').references(() => items.id, { onDelete: 'set null' }),
  parentOutputId: uuid('parent_output_id'),
  attemptNumber: integer('attempt_number').default(1).notNull(),
  patternType: text('pattern_type'),
  source: text('source').notNull(), // 'build_outfits' | 'watchlist_judge' | 'discover' | 'intake' | 'tryon' | 'human'
  aiValue: jsonb('ai_value').default({}).notNull(),
  inputHash: text('input_hash'),
  supersededByOutputId: uuid('superseded_by_output_id'),
  fieldName: text('field_name'),
  sourceHadValue: boolean('source_had_value'),
  occasion: text('occasion'),
  weather: text('weather'),
  category: text('category'),
  layer: text('layer'),
  brand: text('brand'),
  priceBand: text('price_band'),
  recommendation: text('recommendation'),
  checkFlags: text('check_flags').array().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const feedbackEvents = pgTable('feedback_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  outputId: uuid('output_id').notNull().references(() => aiOutputs.id, { onDelete: 'cascade' }),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  event: text('event').notNull(),
  reasons: text('reasons').array().default([]).notNull(),
  newValue: jsonb('new_value'),
  surface: text('surface').default('pwa').notNull(),
  learnable: text('learnable'), // 'full' | 'finicky' | null
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// =============================================================================
// Closed Eval-Production Loop (private, household-scoped, RLS-enabled)
// =============================================================================

export const evalSyncReports = pgTable('eval_sync_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  reportType: text('report_type').notNull(), // 'distribution' | 'correlation' | 'scorecard'
  periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  payload: jsonb('payload').default({}).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const evalCases = pgTable('eval_cases', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  job: text('job').notNull(),
  sourceOutputId: uuid('source_output_id').references(() => aiOutputs.id, { onDelete: 'set null' }),
  sourceEventId: uuid('source_event_id').references(() => feedbackEvents.id, { onDelete: 'set null' }),
  sourceKind: text('source_kind').notNull(),
  status: text('status').default('proposed').notNull(), // 'proposed' | 'approved' | 'rejected' | 'retired'
  isHoldout: boolean('is_holdout').default(false).notNull(),
  priority: integer('priority').default(100).notNull(),
  sliceTags: jsonb('slice_tags').default({}).notNull(),
  inputSnapshot: jsonb('input_snapshot').default({}).notNull(),
  goldLabel: jsonb('gold_label').default({}).notNull(),
  notes: text('notes').default('').notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const evalResults = pgTable('eval_results', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  caseId: uuid('case_id').notNull().references(() => evalCases.id, { onDelete: 'cascade' }),
  runGroupId: uuid('run_group_id').notNull(),
  job: text('job').notNull(),
  promptVersion: text('prompt_version').notNull(),
  model: text('model').notNull(),
  passed: boolean('passed').default(false).notNull(),
  score: text('score'), // mapped to numeric(6,4)
  dimensionScores: jsonb('dimension_scores').default({}).notNull(),
  outputSnapshot: jsonb('output_snapshot').default({}).notNull(),
  inputTokens: integer('input_tokens').default(0).notNull(),
  outputTokens: integer('output_tokens').default(0).notNull(),
  thinkingTokens: integer('thinking_tokens').default(0).notNull(),
  costUsd: text('cost_usd').default('0').notNull(), // mapped to numeric(12,6)
  latencyMs: integer('latency_ms').default(0).notNull(),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const jobRolloutConfigs = pgTable('job_rollout_configs', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  job: text('job').notNull(),
  activePromptVersion: text('active_prompt_version').notNull(),
  activeModel: text('active_model').notNull(),
  candidatePromptVersion: text('candidate_prompt_version'),
  candidateModel: text('candidate_model'),
  candidateSharePct: integer('candidate_share_pct').default(0).notNull(),
  maxCostUsdPerRun: text('max_cost_usd_per_run'), // mapped to numeric(12,6)
  status: text('status').default('stable').notNull(), // 'stable' | 'canary' | 'rolled_back'
  gateStatus: jsonb('gate_status').default({}).notNull(),
  canaryStartedAt: timestamp('canary_started_at', { withTimezone: true }),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex('uq_job_rollout_configs_household_job').on(t.householdId, t.job)]);

// Dec 30: blind grading is removed; past grades stay in this table.
export const tryonGradingSets = pgTable('tryon_grading_sets', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  outfitId: uuid('outfit_id').notNull().references(() => outfits.id, { onDelete: 'cascade' }),
  runId: uuid('run_id'),
  candidates: jsonb('candidates').notNull(),
  status: text('status').default('open').notNull(),
  winnerMediaAssetId: uuid('winner_media_asset_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
});

export const learnedTaste = pgTable('learned_taste', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  featureKey: text('feature_key').notNull(),
  statement: text('statement').notNull(),
  direction: text('direction').notNull(), // '+' | '-'
  alpha: doublePrecision('alpha').default(1).notNull(),
  beta: doublePrecision('beta').default(1).notNull(),
  nEff: doublePrecision('n_eff').default(0).notNull(),
  confidence: doublePrecision('confidence').default(0).notNull(),
  lowConfidence: boolean('low_confidence').default(false).notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'fading' | 'expired'
  evidence: jsonb('evidence').default({}).notNull(),
  override: text('override').default('none').notNull(), // 'none' | 'confirmed' | 'rejected'
  overrideAt: timestamp('override_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex('uq_learned_taste_user_feature').on(t.householdId, t.userId, t.featureKey)]);

// Dec 26 (his words): "Let's add inspirations in the settings ... photos of thier ideal outfits and also tag an occasion".
// Each photo is read once into a short note; Generate sends only the notes (schema/migrations/inspirations.sql).
export const inspirations = pgTable('inspirations', {
  id: uuid('id').defaultRandom().primaryKey(),
  householdId: uuid('household_id').notNull().references(() => households.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  scenarioIds: uuid('scenario_ids').array().default([]).notNull(),
  note: text('note').default('').notNull(),
  // Dec 27: SHA-256 of the photo, so a photo saved again (from Settings or Add outfits) is kept once.
  photoHash: text('photo_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
