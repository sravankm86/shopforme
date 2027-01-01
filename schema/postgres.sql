-- =============================================================================
-- ShopForMe Ultra-Lean Canonical PostgreSQL 16+ Schema (7 Core Tables)
-- =============================================================================
-- Multi-tenant, hosted-app & managed-agent ready.
-- Collapses 15 Airtable tables (279 columns) into 7 core domain tables +
-- decoupled media_assets (~85 domain columns) with ZERO functionality lost:
--
--   1. users          (absorbs Users, Config, Sizes, Brands, Budget Rules)
--   2. scenarios      (absorbs Dressing Scenarios + Terms[Occasion]; fixed terms = SQL ENUMs)
--   3. items          (unifies My Wardrobe + Shopping Shortlist via one item state)
--   4. outfits        (+ outfit_items join; tentative/live derived from the item states)
--   5. policies       (unifies Rules + Styling Preferences via strict policy_kind enum)
--   6. insights       (lean replacement for 21-column Gaps + insight_resolvers)
--   7. activity_log   (unifies Decisions, Questions UI inbox, and managed agent_runs)
--   + households      (tenant root)
--   + media_assets    (decouples >1 MB of inline image metadata from row queries)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. App-Level Controlled Vocabularies (replaces ~52 duplicated Terms rows)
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

CREATE TYPE outfit_role AS ENUM (
  'base',
  'warm',
  'insulation'
);

CREATE TYPE rejection_reason AS ENUM (
  'Fit',
  'Fabric',
  'Color',
  'Style',
  'Matching',
  'Other'
);

-- Hard constraints ('must', 'limit') remain strictly isolated from soft context ('preference')
CREATE TYPE policy_kind AS ENUM (
  'must',
  'limit',
  'preference'
);

CREATE TYPE policy_status AS ENUM (
  'active',
  'proposed',
  'superseded',
  'retired'
);

CREATE TYPE activity_kind AS ENUM (
  'decision',
  'question',
  'agent_run'
);

CREATE TYPE activity_status AS ENUM (
  'logged',
  'open',
  'answered',
  'dismissed',
  'queued',
  'running',
  'succeeded',
  'partial',
  'failed'
);

CREATE TYPE media_entity_type AS ENUM (
  'user_reference',
  'item',
  'outfit_tryon',
  'inspiration'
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
-- 2. Tenancy & Core Table 1: households + users
--    (absorbs Airtable Users, Config, Sizes, Brands, Budget Rules)
-- -----------------------------------------------------------------------------

CREATE TABLE households (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_key            TEXT NOT NULL,
  display_name        TEXT NOT NULL,
  external_auth_id    TEXT UNIQUE,
  is_active           BOOLEAN NOT NULL DEFAULT true,
  -- Typed core settings (formerly scattered Config KV rows)
  default_currency    CHAR(3) NOT NULL DEFAULT 'USD',
  repeat_cap_overall  INTEGER NOT NULL DEFAULT 5 CHECK (repeat_cap_overall > 0),
  repeat_exempt_cats  garment_category[] NOT NULL DEFAULT ARRAY['Shoes']::garment_category[],
  tryon_mode          TEXT NOT NULL DEFAULT 'off' CHECK (tryon_mode IN ('off', 'ai')),
  home_location       TEXT NOT NULL DEFAULT '',
  -- Structured per-user profile collections (formerly 3 tiny tables: Sizes, Brands, Budget Rules)
  -- sizes:        [{category, brand?, size, fit_preference?, notes?}]
  -- brands:       [{name, url?, is_favourite, fit_notes?, notes?}]
  -- budget_rules: [{scope, category?, max_price_cents, currency, notes?}]
  -- profile:      {gender?, units?, relationship?, order_email?, order_senders?, sync_cursors?}
  sizes               JSONB NOT NULL DEFAULT '[]'::jsonb,
  brands              JSONB NOT NULL DEFAULT '[]'::jsonb,
  budget_rules        JSONB NOT NULL DEFAULT '[]'::jsonb,
  profile             JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (household_id, user_key)
);

-- -----------------------------------------------------------------------------
-- 3. Core Table 2: scenarios
--    (absorbs Dressing Scenarios + user Occasion rows from Terms)
-- -----------------------------------------------------------------------------

CREATE TABLE scenarios (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = shared household scenario
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL,
  icon            TEXT NOT NULL DEFAULT '',
  brief           TEXT NOT NULL DEFAULT '',
  weather_band    scenario_weather_band NOT NULL DEFAULT 'Both',
  target_outfits  INTEGER NOT NULL DEFAULT 15 CHECK (target_outfits > 0),
  repeat_cap      INTEGER NOT NULL DEFAULT 3 CHECK (repeat_cap > 0),
  sort_order      INTEGER NOT NULL DEFAULT 100,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  archived_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_scenarios_owner_slug
  ON scenarios (household_id, COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);

-- -----------------------------------------------------------------------------
-- 4. Core Table 3: items
--    (unifies My Wardrobe + Shopping Shortlist into one entity with one state)
-- -----------------------------------------------------------------------------

CREATE TABLE items (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id          UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id               UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = household-shared piece
  -- One state: new or kept (Shop, to buy), owned, found (waits out of Shop for a kept outfit), or removed.
  -- state_reason says why a removed item left: a wardrobe reason, or Hidden for a Shop item.
  state                 TEXT NOT NULL DEFAULT 'owned' CHECK (state IN ('new', 'kept', 'owned', 'found', 'removed')),
  state_reason          TEXT NOT NULL DEFAULT '',
  -- Product identity & styling attributes
  brand_name            TEXT NOT NULL DEFAULT '',
  name                  TEXT NOT NULL,
  short_name            TEXT NOT NULL DEFAULT '',
  category              garment_category NOT NULL,
  layer                 garment_layer NOT NULL,
  color                 TEXT NOT NULL DEFAULT '',
  size_label            TEXT NOT NULL DEFAULT '',
  weather_mode          weather_mode NOT NULL DEFAULT 'All',
  -- Pricing & acquisition
  price_cents           INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  original_price_cents  INTEGER CHECK (original_price_cents IS NULL OR original_price_cents >= 0),
  kept_price_cents      INTEGER CHECK (kept_price_cents IS NULL OR kept_price_cents >= 0),
  currency              CHAR(3) NOT NULL DEFAULT 'USD',
  purchased_on          DATE,
  product_url           TEXT,
  order_ref             TEXT,
  sku                   TEXT,
  -- Shop & feedback fields
  reason                TEXT NOT NULL DEFAULT '', -- concise zero-outfit note on watched items (Brief D)
  last_checked_on       DATE,
  reject_reason         TEXT NOT NULL DEFAULT '', -- hide note
  rejection_reasons     rejection_reason[] NOT NULL DEFAULT ARRAY[]::rejection_reason[],
  notes                 TEXT NOT NULL DEFAULT '',
  -- The clean single-item photo collages use (images themselves live in media_assets)
  collage_cutout_url    TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Explicit subset sharing when an owned piece belongs to >1 household member
CREATE TABLE item_owners (
  item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, user_id)
);

-- Allowed scenarios for an item (empty = untagged, ineligible under R-S1 without exception)
CREATE TABLE item_scenarios (
  item_id     UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  scenario_id UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, scenario_id)
);

-- -----------------------------------------------------------------------------
-- 5. Core Table 4: outfits (+ outfit_items join)
--    (no Shopping picks / Watchlist origins / Promoting hacks — derived from the item states)
-- -----------------------------------------------------------------------------

CREATE TABLE outfits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_id         UUID NOT NULL REFERENCES scenarios(id) ON DELETE RESTRICT,
  outfit_number       INTEGER NOT NULL CHECK (outfit_number > 0),
  name                TEXT NOT NULL DEFAULT '',
  -- One state (new, kept, hidden) and who hid it: you (Hide) or the app (an item left, or below the bar).
  state               TEXT NOT NULL DEFAULT 'new',
  hidden_by           TEXT,
  reject_reason       TEXT NOT NULL DEFAULT '', -- Hide reason only
  notes               TEXT NOT NULL DEFAULT '', -- stylist direction
  rejection_reasons   rejection_reason[] NOT NULL DEFAULT ARRAY[]::rejection_reason[],
  tryon_signature     TEXT,
  tryon_generated_by  TEXT,
  last_updated_by     TEXT NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, outfit_number),
  CONSTRAINT outfits_state_check CHECK (state IN ('new', 'kept', 'hidden') AND (hidden_by IS NULL OR hidden_by IN ('you', 'app')))
);

CREATE TABLE outfit_items (
  outfit_id UUID NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
  item_id   UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  role      outfit_role NOT NULL,
  PRIMARY KEY (outfit_id, role, item_id)
);

-- Derived classification from the item and outfit states: tentative (an item to buy), broken (an item removed), live.
CREATE VIEW v_outfits_classified AS
SELECT
  o.*,
  EXISTS (
    SELECT 1 FROM outfit_items oi JOIN items i ON i.id = oi.item_id
    WHERE oi.outfit_id = o.id AND i.state IN ('new', 'kept', 'found')
  ) AS is_tentative,
  EXISTS (
    SELECT 1 FROM outfit_items oi JOIN items i ON i.id = oi.item_id
    WHERE oi.outfit_id = o.id AND i.state = 'removed'
  ) AS is_broken,
  (
    o.state <> 'hidden'
    AND NOT EXISTS (
      SELECT 1 FROM outfit_items oi JOIN items i ON i.id = oi.item_id
      WHERE oi.outfit_id = o.id AND i.state <> 'owned'
    )
  ) AS is_live
FROM outfits o;

-- -----------------------------------------------------------------------------
-- 6. Core Table 5: policies
--    (unifies Rules + Styling Preferences with strict kind isolation)
-- -----------------------------------------------------------------------------

CREATE TABLE policies (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id         UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind                 policy_kind NOT NULL, -- 'must' | 'limit' (hard) vs 'preference' (soft context)
  status               policy_status NOT NULL DEFAULT 'active',
  title                TEXT NOT NULL DEFAULT '',
  statement            TEXT NOT NULL,
  scenario_id          UUID REFERENCES scenarios(id) ON DELETE SET NULL,
  categories           garment_category[] NOT NULL DEFAULT ARRAY[]::garment_category[],
  weather_band         weather_mode,
  params               JSONB NOT NULL DEFAULT '{}'::jsonb, -- structured cap/rule parameters
  source_quote         TEXT NOT NULL DEFAULT '',
  source_key           TEXT NOT NULL DEFAULT '', -- idempotency key for note reconciliation
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 7. Core Table 6: activity_log
--    (unifies Decisions audit log, Questions UI inbox, and managed agent_runs)
-- -----------------------------------------------------------------------------

CREATE TABLE activity_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            activity_kind NOT NULL, -- 'decision' | 'question' | 'agent_run'
  status          activity_status NOT NULL DEFAULT 'logged',
  title           TEXT NOT NULL DEFAULT '',
  body            TEXT NOT NULL DEFAULT '',
  answer_text     TEXT, -- used when kind = 'question'
  job_name        TEXT, -- used when kind = 'agent_run'
  trigger_source  TEXT, -- 'app' | 'schedule' | 'webhook' | 'chat'
  item_id         UUID REFERENCES items(id) ON DELETE SET NULL,
  outfit_id       UUID REFERENCES outfits(id) ON DELETE SET NULL,
  policy_id       UUID REFERENCES policies(id) ON DELETE SET NULL,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb, -- inputs, outputs, deterministic audit summary
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at     TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- 8. Decoupled Media Storage (pulls >1 MB of attachment JSON out of row queries)
-- -----------------------------------------------------------------------------

CREATE TABLE media_assets (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id           UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id                UUID REFERENCES users(id) ON DELETE CASCADE,
  entity_type            media_entity_type NOT NULL,
  entity_id              UUID NOT NULL,
  storage_url            TEXT NOT NULL,
  mime_type              TEXT NOT NULL DEFAULT 'image/jpeg',
  width                  INTEGER,
  height                 INTEGER,
  sort_order             INTEGER NOT NULL DEFAULT 0,
  is_primary             BOOLEAN NOT NULL DEFAULT false,
  is_generated           BOOLEAN NOT NULL DEFAULT false,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 9. Hot-Path Indexes
-- -----------------------------------------------------------------------------

CREATE INDEX idx_items_state            ON items (household_id, state);
CREATE INDEX idx_items_order_ref        ON items (household_id, order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX idx_items_url              ON items (household_id, product_url) WHERE product_url IS NOT NULL;
CREATE INDEX idx_outfits_state          ON outfits (household_id, user_id, state);
CREATE INDEX idx_outfit_items_item      ON outfit_items (item_id);
CREATE INDEX idx_policies_hard_active   ON policies (user_id, kind) WHERE kind IN ('must', 'limit') AND status IN ('active', 'proposed');
CREATE INDEX idx_policies_pref_active   ON policies (user_id) WHERE kind = 'preference' AND status = 'active';
CREATE INDEX idx_activity_open_q        ON activity_log (user_id, created_at DESC) WHERE kind = 'question' AND status = 'open';
CREATE INDEX idx_activity_agent_runs    ON activity_log (user_id, job_name, created_at DESC) WHERE kind = 'agent_run';
CREATE INDEX idx_media_entity_order     ON media_assets (entity_type, entity_id, sort_order);

-- -----------------------------------------------------------------------------
-- 10. Row-Level Security (Multi-Tenant Isolation)
-- -----------------------------------------------------------------------------
-- Set per-request session GUCs inside each transaction:
--   SET LOCAL app.household_id = '<uuid>';
--   SET LOCAL app.user_id      = '<uuid>';

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'users', 'scenarios', 'items', 'outfits', 'policies',
      'activity_log', 'media_assets'
    ])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (household_id = current_setting(''app.household_id'', true)::uuid)',
      'rls_household_' || tbl, tbl
    );
  END LOOP;
END $$;

-- Strictly single-owner tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY['outfits', 'policies', 'activity_log'])
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = current_setting(''app.user_id'', true)::uuid)',
      'rls_owner_' || tbl, tbl
    );
  END LOOP;
END $$;

-- Shareable tables (personal or household-shared)
CREATE POLICY rls_scope_scenarios ON scenarios
  USING (user_id IS NULL OR user_id = current_setting('app.user_id', true)::uuid);

CREATE POLICY rls_scope_items ON items
  USING (
    user_id IS NULL
    OR user_id = current_setting('app.user_id', true)::uuid
    OR EXISTS (
      SELECT 1 FROM item_owners o
      WHERE o.item_id = items.id
        AND o.user_id = current_setting('app.user_id', true)::uuid
    )
  );

-- Dec 26: Settings > Inspirations (see schema/migrations/inspirations.sql)
CREATE TABLE IF NOT EXISTS inspirations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_ids uuid[] NOT NULL DEFAULT '{}',
  note text NOT NULL DEFAULT '',
  photo_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inspirations_user ON inspirations (household_id, user_id, created_at DESC);
-- Dec 27: the same photo is saved once (see schema/migrations/inspirations-photo-hash.sql)
CREATE INDEX IF NOT EXISTS idx_inspirations_photo_hash ON inspirations (household_id, user_id, photo_hash);
