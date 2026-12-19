-- =============================================================================
-- ShopForMe Canonical PostgreSQL 16+ Schema (Multi-Tenant, Managed-Agent Ready)
-- =============================================================================
-- Design goals:
--   1. Clear App-level vs Tenant-level separation: fixed taxonomies are SQL ENUMs
--      (no per-user framework Terms duplication).
--   2. Strict 3NF with real foreign keys, composite unique constraints, and
--      normalized join tables (outfit_pieces replaces 4 parallel link arrays).
--   3. Multi-tenant Row-Level Security (RLS) keyed by app.household_id & app.user_id.
--   4. Separate media_assets table so list queries never pull megabytes of image blobs.
--   5. First-class agent_runs table for hosted managed-agent orchestration & COGS tracking.
--   6. Optional airtable_id columns for idempotent one-shot migration from Airtable v4.25.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. App-level controlled vocabularies (replaces ~52 framework Terms rows)
-- -----------------------------------------------------------------------------

CREATE TYPE garment_category AS ENUM (
  'Shirts',
  'Sweaters',
  'Pants',
  'Shorts',
  'Outerwear',
  'One-pieces',
  'Sets',
  'Shoes',
  'Accessories'
);

CREATE TYPE garment_layer AS ENUM (
  'Base',
  'Shoes',
  'Dress Jacket',
  'Warm',
  'Insulation'
);

CREATE TYPE weather_mode AS ENUM (
  'Hot',
  'Cold',
  'All'
);

CREATE TYPE scenario_weather_band AS ENUM (
  'Hot',
  'Cold',
  'Both'
);

CREATE TYPE scenario_kind AS ENUM (
  'Standing',
  'Trip',
  'One-off'
);

CREATE TYPE piece_status AS ENUM (
  'Unconfirmed',
  'Kept',
  'Return started',
  'Returned',
  'Worn out',
  'Outgrown',
  'Passed on',
  'Out of style'
);

CREATE TYPE acquisition_status AS ENUM (
  'Owned',
  'Ordered',
  'Returned',
  'Cancelled',
  'Uncertain'
);

CREATE TYPE watchlist_status AS ENUM (
  'Watchlisted',
  'Promoting',
  'Purchased',
  'Archived'
);

CREATE TYPE watchlist_decision AS ENUM (
  'Liked',
  'Passed'
);

CREATE TYPE watchlist_recommendation AS ENUM (
  'Buy',
  'No buy'
);

CREATE TYPE outfit_piece_role AS ENUM (
  'base',
  'warm',
  'insulation',
  'pick'
);

CREATE TYPE rejection_reason AS ENUM (
  'Fit',
  'Fabric',
  'Color',
  'Style',
  'Matching',
  'Other'
);

CREATE TYPE rule_kind AS ENUM (
  'Must',
  'Limit'
);

CREATE TYPE rule_status AS ENUM (
  'Active',
  'Proposed',
  'Superseded',
  'Retired'
);

CREATE TYPE insight_status AS ENUM (
  'Open',
  'Accepted',
  'Rejected',
  'Closed'
);

CREATE TYPE question_status AS ENUM (
  'Open',
  'Answered',
  'Dismissed'
);

CREATE TYPE media_entity_type AS ENUM (
  'user_reference',
  'wardrobe_item',
  'watchlist_item',
  'outfit_tryon'
);

CREATE TYPE agent_run_status AS ENUM (
  'queued',
  'running',
  'succeeded',
  'partial',
  'failed'
);

-- Shared updated_at trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tenancy & Identity
-- -----------------------------------------------------------------------------

CREATE TABLE households (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  airtable_base_id  TEXT UNIQUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id      UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_key          TEXT NOT NULL,
  display_name      TEXT NOT NULL,
  external_auth_id  TEXT UNIQUE,
  is_active         BOOLEAN NOT NULL DEFAULT true,
  airtable_id       TEXT UNIQUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (household_id, user_key)
);

-- Typed per-user settings (replaces overloaded Airtable Config KV table)
CREATE TABLE user_settings (
  user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  default_currency    CHAR(3) NOT NULL DEFAULT 'USD',
  repeat_cap_overall  INTEGER NOT NULL DEFAULT 5 CHECK (repeat_cap_overall > 0),
  repeat_exempt_cats  garment_category[] NOT NULL DEFAULT ARRAY['Shoes']::garment_category[],
  tryon_mode          TEXT NOT NULL DEFAULT 'off' CHECK (tryon_mode IN ('off', 'ai')),
  email_sync_cursor   JSONB NOT NULL DEFAULT '{}'::jsonb,
  extra_config        JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Scenarios (merges Airtable Dressing Scenarios + user Occasion Terms)
-- -----------------------------------------------------------------------------

CREATE TABLE scenarios (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = shared household scenario
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL,
  icon            TEXT NOT NULL DEFAULT '',
  brief           TEXT NOT NULL DEFAULT '',
  kind            scenario_kind NOT NULL DEFAULT 'Standing',
  weather_band    scenario_weather_band NOT NULL DEFAULT 'Both',
  target_outfits  INTEGER NOT NULL DEFAULT 15 CHECK (target_outfits > 0),
  repeat_cap      INTEGER NOT NULL DEFAULT 3 CHECK (repeat_cap > 0),
  sort_order      INTEGER NOT NULL DEFAULT 100,
  start_date      DATE,
  end_date        DATE,
  location        TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  archived_at     TIMESTAMPTZ,
  maps_to_id      UUID REFERENCES scenarios(id) ON DELETE SET NULL, -- retired alias redirect
  airtable_id     TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE UNIQUE INDEX uq_scenarios_owner_slug
  ON scenarios (household_id, COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);

-- -----------------------------------------------------------------------------
-- 4. Brands, Sizes & Budget Rules (clean 3NF user-profile tables)
-- -----------------------------------------------------------------------------

CREATE TABLE brands (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = household shared
  name            TEXT NOT NULL,
  website_url     TEXT,
  is_favourite    BOOLEAN NOT NULL DEFAULT false,
  fit_notes       TEXT NOT NULL DEFAULT '',
  notes           TEXT NOT NULL DEFAULT '',
  airtable_id     TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_brands_owner_name
  ON brands (household_id, COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

CREATE TABLE sizes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category        garment_category NOT NULL,
  brand_id        UUID REFERENCES brands(id) ON DELETE SET NULL,
  size_value      TEXT NOT NULL,
  fit_preference  TEXT NOT NULL DEFAULT '',
  notes           TEXT NOT NULL DEFAULT '',
  airtable_id     TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_sizes_user_cat_brand
  ON sizes (user_id, category, COALESCE(brand_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE budget_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category        garment_category, -- NULL = overall / all categories
  max_price_cents INTEGER NOT NULL CHECK (max_price_cents >= 0),
  currency        CHAR(3) NOT NULL DEFAULT 'USD',
  period          TEXT NOT NULL DEFAULT 'per_item', -- e.g. per_item, monthly, seasonal, annual
  notes           TEXT NOT NULL DEFAULT '',
  is_active       BOOLEAN NOT NULL DEFAULT true,
  airtable_id     TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 5. Shopping Watchlist & Wardrobe Inventory
-- -----------------------------------------------------------------------------

CREATE TABLE watchlist_items (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id         UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  brand_id             UUID REFERENCES brands(id) ON DELETE SET NULL,
  brand_name           TEXT NOT NULL DEFAULT '',
  product_name         TEXT NOT NULL,
  short_name           TEXT NOT NULL DEFAULT '',
  category             garment_category,
  layer                garment_layer,
  color                TEXT NOT NULL DEFAULT '',
  size_label           TEXT NOT NULL DEFAULT '',
  weather_mode         weather_mode NOT NULL DEFAULT 'All',
  price_cents          INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  original_price_cents INTEGER CHECK (original_price_cents IS NULL OR original_price_cents >= 0),
  currency             CHAR(3) NOT NULL DEFAULT 'USD',
  product_url          TEXT,
  status               watchlist_status NOT NULL DEFAULT 'Watchlisted',
  decision             watchlist_decision,
  recommendation       watchlist_recommendation,
  reason               TEXT NOT NULL DEFAULT '',
  pass_reason          TEXT NOT NULL DEFAULT '',
  rejection_reasons    rejection_reason[] NOT NULL DEFAULT ARRAY[]::rejection_reason[],
  notes                TEXT NOT NULL DEFAULT '',
  collage_crop         TEXT,
  collage_cutout_url   TEXT,
  decided_on           DATE,
  last_checked_on      DATE,
  airtable_id          TEXT UNIQUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE watchlist_item_scenarios (
  watchlist_item_id UUID NOT NULL REFERENCES watchlist_items(id) ON DELETE CASCADE,
  scenario_id       UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  PRIMARY KEY (watchlist_item_id, scenario_id)
);

CREATE TABLE wardrobe_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id             UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = explicitly shared household piece
  brand_id            UUID REFERENCES brands(id) ON DELETE SET NULL,
  brand_name          TEXT NOT NULL DEFAULT '',
  item_name           TEXT NOT NULL,
  short_name          TEXT NOT NULL DEFAULT '',
  category            garment_category NOT NULL,
  layer               garment_layer NOT NULL,
  color               TEXT NOT NULL DEFAULT '',
  size_label          TEXT NOT NULL DEFAULT '',
  weather_mode        weather_mode NOT NULL DEFAULT 'All',
  status              piece_status NOT NULL DEFAULT 'Kept',
  acquisition_status  acquisition_status NOT NULL DEFAULT 'Owned',
  purchased_on        DATE,
  price_cents         INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  currency            CHAR(3) NOT NULL DEFAULT 'USD',
  product_url         TEXT,
  order_ref           TEXT, -- normalized retailer order/line key for dedupe
  sku                 TEXT,
  is_rejected         BOOLEAN NOT NULL DEFAULT false,
  reject_reason       TEXT NOT NULL DEFAULT '',
  rejection_reasons   rejection_reason[] NOT NULL DEFAULT ARRAY[]::rejection_reason[],
  notes               TEXT NOT NULL DEFAULT '',
  collage_crop        TEXT,
  collage_cutout_url  TEXT,
  source_watchlist_id UUID REFERENCES watchlist_items(id) ON DELETE SET NULL,
  airtable_id         TEXT UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Out of style pieces are always marked rejected for taste exclusion
  CHECK (status <> 'Out of style' OR is_rejected = true)
);

-- Explicit multi-owner sharing table when a garment belongs to a subset of household members
CREATE TABLE wardrobe_item_owners (
  wardrobe_item_id UUID NOT NULL REFERENCES wardrobe_items(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (wardrobe_item_id, user_id)
);

CREATE TABLE wardrobe_item_scenarios (
  wardrobe_item_id UUID NOT NULL REFERENCES wardrobe_items(id) ON DELETE CASCADE,
  scenario_id      UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  PRIMARY KEY (wardrobe_item_id, scenario_id)
);

-- -----------------------------------------------------------------------------
-- 6. Outfits & Normalized Piece Composition
-- -----------------------------------------------------------------------------

CREATE TABLE outfits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_id         UUID NOT NULL REFERENCES scenarios(id) ON DELETE RESTRICT,
  outfit_number       INTEGER NOT NULL CHECK (outfit_number > 0),
  name                TEXT NOT NULL DEFAULT '',
  is_locked           BOOLEAN NOT NULL DEFAULT false,
  is_rejected         BOOLEAN NOT NULL DEFAULT false,
  reject_reason       TEXT NOT NULL DEFAULT '', -- also stores contextual note on live looks
  rejection_reasons   rejection_reason[] NOT NULL DEFAULT ARRAY[]::rejection_reason[],
  is_retired          BOOLEAN NOT NULL DEFAULT false,
  tryon_signature     TEXT,
  tryon_generated_by  TEXT,
  last_updated_by     TEXT NOT NULL DEFAULT '',
  airtable_id         TEXT UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, outfit_number),
  CHECK (NOT (is_locked AND is_rejected))
);

-- Replaces 4 parallel Airtable link columns (Wardrobe Items, Warm layer, Insulation, Shopping picks)
CREATE TABLE outfit_pieces (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outfit_id         UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  role              outfit_piece_role NOT NULL,
  wardrobe_item_id  UUID REFERENCES wardrobe_items(id) ON DELETE RESTRICT,
  watchlist_item_id UUID REFERENCES watchlist_items(id) ON DELETE RESTRICT,
  CHECK (num_nonnulls(wardrobe_item_id, watchlist_item_id) = 1),
  CHECK ((role = 'pick' AND watchlist_item_id IS NOT NULL)
      OR (role <> 'pick' AND wardrobe_item_id IS NOT NULL))
);

CREATE UNIQUE INDEX uq_outfit_piece_wardrobe
  ON outfit_pieces (outfit_id, role, wardrobe_item_id) WHERE wardrobe_item_id IS NOT NULL;
CREATE UNIQUE INDEX uq_outfit_piece_watchlist
  ON outfit_pieces (outfit_id, watchlist_item_id) WHERE watchlist_item_id IS NOT NULL;

-- Retains immutable watchlist dependency provenance after purchase promotion
CREATE TABLE outfit_watchlist_origins (
  outfit_id         UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  watchlist_item_id UUID NOT NULL REFERENCES watchlist_items(id) ON DELETE CASCADE,
  PRIMARY KEY (outfit_id, watchlist_item_id)
);

-- -----------------------------------------------------------------------------
-- 7. Rules, Styling Preferences & Insights (Gaps)
-- -----------------------------------------------------------------------------

CREATE TABLE rules (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind                rule_kind NOT NULL,
  title               TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  category            garment_category,
  scenario_id         UUID REFERENCES scenarios(id) ON DELETE SET NULL,
  weather_band        scenario_weather_band,
  params              JSONB NOT NULL DEFAULT '{}'::jsonb, -- e.g. {"cap": 3, "scope": "per_occasion"}
  source_quote        TEXT NOT NULL DEFAULT '',
  status              rule_status NOT NULL DEFAULT 'Active',
  supersedes_rule_id  UUID REFERENCES rules(id) ON DELETE SET NULL,
  airtable_id         TEXT UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Separate from hard Rules so expressed soft taste never conflates with Must/Limit constraints
CREATE TABLE styling_preferences (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_id     UUID REFERENCES scenarios(id) ON DELETE SET NULL,
  categories      garment_category[] NOT NULL DEFAULT ARRAY[]::garment_category[],
  weather_band    weather_mode,
  preference_text TEXT NOT NULL,
  source_quote    TEXT NOT NULL DEFAULT '',
  source_key      TEXT NOT NULL DEFAULT '', -- idempotency key for reconciliation
  is_active       BOOLEAN NOT NULL DEFAULT true,
  airtable_id     TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Renamed cleanly from Airtable "Gaps"
CREATE TABLE insights (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_id     UUID REFERENCES scenarios(id) ON DELETE SET NULL,
  category        garment_category,
  layer           garment_layer,
  weather_band    scenario_weather_band,
  problem         TEXT NOT NULL,
  solution        TEXT NOT NULL DEFAULT '',
  evidence        TEXT NOT NULL DEFAULT '',
  status          insight_status NOT NULL DEFAULT 'Open',
  airtable_id     TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE insight_resolvers (
  insight_id        UUID NOT NULL REFERENCES insights(id) ON DELETE CASCADE,
  wardrobe_item_id  UUID NOT NULL REFERENCES wardrobe_items(id) ON DELETE CASCADE,
  PRIMARY KEY (insight_id, wardrobe_item_id)
);

-- -----------------------------------------------------------------------------
-- 8. Audit Log (Decisions), Open Questions, Media Assets & Managed Agent Runs
-- -----------------------------------------------------------------------------

CREATE TABLE decisions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id      UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  summary           TEXT NOT NULL,
  reason            TEXT NOT NULL DEFAULT '',
  decided_on        DATE NOT NULL DEFAULT CURRENT_DATE,
  wardrobe_item_id  UUID REFERENCES wardrobe_items(id) ON DELETE SET NULL,
  watchlist_item_id UUID REFERENCES watchlist_items(id) ON DELETE SET NULL,
  outfit_id         UUID REFERENCES outfits(id) ON DELETE SET NULL,
  rule_id           UUID REFERENCES rules(id) ON DELETE SET NULL,
  insight_id        UUID REFERENCES insights(id) ON DELETE SET NULL,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  airtable_id       TEXT UNIQUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE questions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id      UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_text     TEXT NOT NULL,
  context           TEXT NOT NULL DEFAULT '',
  answer_text       TEXT,
  status            question_status NOT NULL DEFAULT 'Open',
  wardrobe_item_id  UUID REFERENCES wardrobe_items(id) ON DELETE SET NULL,
  outfit_id         UUID REFERENCES outfits(id) ON DELETE SET NULL,
  airtable_id       TEXT UNIQUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Dedicated media table: list queries stay tiny (KB instead of MB of attachment JSON)
CREATE TABLE media_assets (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id           UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id                UUID REFERENCES users(id) ON DELETE CASCADE,
  entity_type            media_entity_type NOT NULL,
  entity_id              UUID NOT NULL,
  storage_url            TEXT NOT NULL,
  thumbnail_url          TEXT,
  mime_type              TEXT NOT NULL DEFAULT 'image/jpeg',
  width                  INTEGER,
  height                 INTEGER,
  sort_order             INTEGER NOT NULL DEFAULT 0,
  is_primary             BOOLEAN NOT NULL DEFAULT false,
  is_generated           BOOLEAN NOT NULL DEFAULT false,
  airtable_attachment_id TEXT UNIQUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- First-class execution & COGS tracking for hosted managed agents
CREATE TABLE agent_runs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_name        TEXT NOT NULL, -- e.g. 'build_outfits', 'discover_shopping', 'judge_watchlist', 'generate_tryon'
  trigger_source  TEXT NOT NULL DEFAULT 'app', -- 'app' | 'schedule' | 'webhook' | 'chat'
  model_name      TEXT,
  status          agent_run_status NOT NULL DEFAULT 'queued',
  input_payload   JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_summary  JSONB NOT NULL DEFAULT '{}'::jsonb,
  audit_result    JSONB NOT NULL DEFAULT '{}'::jsonb,
  input_tokens    INTEGER NOT NULL DEFAULT 0,
  output_tokens   INTEGER NOT NULL DEFAULT 0,
  error_message   TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at     TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- 9. Hot-Path Indexes
-- -----------------------------------------------------------------------------

CREATE INDEX idx_wardrobe_user_status ON wardrobe_items (household_id, user_id, status);
CREATE INDEX idx_wardrobe_order_ref   ON wardrobe_items (household_id, order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX idx_wardrobe_url         ON wardrobe_items (household_id, product_url) WHERE product_url IS NOT NULL;
CREATE INDEX idx_watchlist_user_stat  ON watchlist_items (household_id, user_id, status);
CREATE INDEX idx_outfits_user_live    ON outfits (user_id, scenario_id) WHERE NOT is_rejected AND NOT is_retired;
CREATE INDEX idx_outfit_pieces_ward   ON outfit_pieces (wardrobe_item_id) WHERE wardrobe_item_id IS NOT NULL;
CREATE INDEX idx_outfit_pieces_watch  ON outfit_pieces (watchlist_item_id) WHERE watchlist_item_id IS NOT NULL;
CREATE INDEX idx_rules_user_active    ON rules (user_id, status) WHERE status IN ('Active', 'Proposed');
CREATE INDEX idx_prefs_user_active    ON styling_preferences (user_id) WHERE is_active;
CREATE INDEX idx_insights_user_open   ON insights (user_id, status) WHERE status IN ('Open', 'Accepted');
CREATE INDEX idx_media_entity_order   ON media_assets (entity_type, entity_id, sort_order);
CREATE INDEX idx_agent_runs_user_job  ON agent_runs (user_id, job_name, started_at DESC);

-- -----------------------------------------------------------------------------
-- 10. Row-Level Security (Multi-Tenant Isolation)
-- -----------------------------------------------------------------------------
-- Application sets per-request session GUCs inside each transaction:
--   SET LOCAL app.household_id = '<uuid>';
--   SET LOCAL app.user_id      = '<uuid>';

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'users', 'user_settings', 'scenarios', 'brands', 'sizes', 'budget_rules',
      'watchlist_items', 'wardrobe_items', 'outfits', 'rules',
      'styling_preferences', 'insights', 'decisions', 'questions',
      'media_assets', 'agent_runs'
    ])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (household_id = current_setting(''app.household_id'', true)::uuid)',
      'rls_household_' || tbl, tbl
    );
  END LOOP;
END $$;

-- Strict single-owner tables: only the resolved user can read/write their own rows
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'user_settings', 'outfits', 'rules', 'budget_rules',
      'styling_preferences', 'insights', 'sizes', 'watchlist_items',
      'decisions', 'questions', 'agent_runs'
    ])
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = current_setting(''app.user_id'', true)::uuid)',
      'rls_owner_' || tbl, tbl
    );
  END LOOP;
END $$;

-- Shareable tables: visible when personal (user_id = current) or household-shared (user_id IS NULL)
CREATE POLICY rls_scope_scenarios ON scenarios
  USING (user_id IS NULL OR user_id = current_setting('app.user_id', true)::uuid);

CREATE POLICY rls_scope_brands ON brands
  USING (user_id IS NULL OR user_id = current_setting('app.user_id', true)::uuid);

CREATE POLICY rls_scope_wardrobe ON wardrobe_items
  USING (
    user_id IS NULL
    OR user_id = current_setting('app.user_id', true)::uuid
    OR EXISTS (
      SELECT 1 FROM wardrobe_item_owners o
      WHERE o.wardrobe_item_id = wardrobe_items.id
        AND o.user_id = current_setting('app.user_id', true)::uuid
    )
  );
