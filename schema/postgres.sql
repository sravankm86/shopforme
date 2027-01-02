-- shopforme database, the whole schema as it stands (Jan 1, 2027).
-- Built by running the old postgres.sql and every migration in order on an empty Postgres 16, then dumped
-- schema-only. It replaces schema/migrations/ (all applied on Neon); Git history keeps those files.
-- Use: psql "$DATABASE_URL" -f schema/postgres.sql on an empty database. Future changes: add a migration file
-- next to this one, apply it by hand, then refresh this file.

--
-- PostgreSQL database dump
--

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

--
-- Name: activity_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.activity_kind AS ENUM (
    'decision',
    'question',
    'agent_run'
);

--
-- Name: activity_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.activity_status AS ENUM (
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

--
-- Name: garment_category; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.garment_category AS ENUM (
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

--
-- Name: garment_layer; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.garment_layer AS ENUM (
    'Base',
    'Shoes',
    'Dress Jacket',
    'Warm',
    'Insulation'
);

--
-- Name: media_entity_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.media_entity_type AS ENUM (
    'user_reference',
    'item',
    'outfit_tryon',
    'inspiration'
);

--
-- Name: outfit_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.outfit_role AS ENUM (
    'base',
    'warm',
    'insulation'
);

--
-- Name: policy_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.policy_kind AS ENUM (
    'must',
    'limit',
    'preference'
);

--
-- Name: policy_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.policy_status AS ENUM (
    'active',
    'proposed',
    'superseded',
    'retired'
);

--
-- Name: rejection_reason; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.rejection_reason AS ENUM (
    'Fit',
    'Fabric',
    'Color',
    'Style',
    'Matching',
    'Other'
);

--
-- Name: scenario_weather_band; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.scenario_weather_band AS ENUM (
    'Hot',
    'Cold',
    'Both'
);

--
-- Name: weather_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.weather_mode AS ENUM (
    'Hot',
    'Cold',
    'All'
);

--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activity_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    kind public.activity_kind NOT NULL,
    status public.activity_status DEFAULT 'logged'::public.activity_status NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    answer_text text,
    job_name text,
    trigger_source text,
    item_id uuid,
    outfit_id uuid,
    policy_id uuid,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone
);

--
-- Name: ai_outputs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_outputs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    run_id uuid,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    job text NOT NULL,
    kind text NOT NULL,
    item_id uuid,
    outfit_id uuid,
    anchor_item_id uuid,
    source text NOT NULL,
    ai_value jsonb DEFAULT '{}'::jsonb NOT NULL,
    input_hash text,
    superseded_by_output_id uuid,
    field_name text,
    source_had_value boolean,
    occasion text,
    weather text,
    category text,
    layer text,
    brand text,
    price_band text,
    recommendation text,
    check_flags text[] DEFAULT '{}'::text[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_output_id uuid,
    attempt_number integer DEFAULT 1 NOT NULL,
    pattern_type text,
    CONSTRAINT ai_outputs_kind_check CHECK ((kind = ANY (ARRAY['intake_field'::text, 'look'::text, 'judgment'::text, 'pick'::text, 'tryon_image'::text]))),
    CONSTRAINT ai_outputs_source_check CHECK ((source = ANY (ARRAY['build_outfits'::text, 'watchlist_judge'::text, 'discover'::text, 'intake'::text, 'tryon'::text, 'human'::text])))
);

--
-- Name: ai_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    job text NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    trigger text NOT NULL,
    model text NOT NULL,
    prompt_version text NOT NULL,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    thinking_tokens integer DEFAULT 0 NOT NULL,
    cached_tokens integer DEFAULT 0 NOT NULL,
    tool_tokens integer DEFAULT 0 NOT NULL,
    search_queries integer DEFAULT 0 NOT NULL,
    cost_usd numeric(12,6) DEFAULT 0 NOT NULL,
    latency_ms integer DEFAULT 0 NOT NULL,
    status text NOT NULL,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_output_id uuid,
    input_snapshot jsonb,
    CONSTRAINT ai_runs_status_check CHECK ((status = ANY (ARRAY['ok'::text, 'failed'::text, 'no_output'::text]))),
    CONSTRAINT ai_runs_trigger_check CHECK ((trigger = ANY (ARRAY['auto'::text, 'user'::text, 'retry'::text, 'fix'::text])))
);

--
-- Name: eval_cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eval_cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    job text NOT NULL,
    source_output_id uuid,
    source_event_id uuid,
    source_kind text NOT NULL,
    status text DEFAULT 'proposed'::text NOT NULL,
    is_holdout boolean DEFAULT false NOT NULL,
    priority integer DEFAULT 100 NOT NULL,
    slice_tags jsonb DEFAULT '{}'::jsonb NOT NULL,
    input_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    gold_label jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eval_cases_status_check CHECK ((status = ANY (ARRAY['proposed'::text, 'approved'::text, 'rejected'::text, 'retired'::text])))
);

--
-- Name: feedback_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feedback_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    output_id uuid NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    event text NOT NULL,
    reasons text[] DEFAULT '{}'::text[] NOT NULL,
    new_value jsonb,
    surface text DEFAULT 'pwa'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    learnable text,
    CONSTRAINT feedback_events_event_check CHECK ((event = ANY (ARRAY['seen'::text, 'edited'::text, 'rejected'::text, 'redo'::text, 'saved'::text, 'liked'::text, 'passed'::text, 'bought'::text, 'cleared'::text, 'link_checked'::text, 'fix_requested'::text, 'graded'::text]))),
    CONSTRAINT feedback_events_learnable_check CHECK (((learnable IS NULL) OR (learnable = ANY (ARRAY['full'::text, 'finicky'::text]))))
);

--
-- Name: households; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.households (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: inspirations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inspirations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    scenario_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    photo_hash text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: item_owners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.item_owners (
    item_id uuid NOT NULL,
    user_id uuid NOT NULL
);

--
-- Name: item_scenarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.item_scenarios (
    item_id uuid NOT NULL,
    scenario_id uuid NOT NULL
);

--
-- Name: items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid,
    brand_name text DEFAULT ''::text NOT NULL,
    name text NOT NULL,
    short_name text DEFAULT ''::text NOT NULL,
    category public.garment_category NOT NULL,
    layer public.garment_layer NOT NULL,
    color text DEFAULT ''::text NOT NULL,
    size_label text DEFAULT ''::text NOT NULL,
    weather_mode public.weather_mode DEFAULT 'All'::public.weather_mode NOT NULL,
    price_cents integer,
    original_price_cents integer,
    kept_price_cents integer,
    currency character(3) DEFAULT 'USD'::bpchar NOT NULL,
    purchased_on date,
    product_url text,
    order_ref text,
    sku text,
    reason text DEFAULT ''::text NOT NULL,
    last_checked_on date,
    reject_reason text DEFAULT ''::text NOT NULL,
    rejection_reasons public.rejection_reason[] DEFAULT ARRAY[]::public.rejection_reason[] NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    collage_cutout_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    style_tags jsonb,
    state text DEFAULT 'owned'::text NOT NULL,
    state_reason text DEFAULT ''::text NOT NULL,
    CONSTRAINT items_kept_price_cents_check CHECK (((kept_price_cents IS NULL) OR (kept_price_cents >= 0))),
    CONSTRAINT items_original_price_cents_check CHECK (((original_price_cents IS NULL) OR (original_price_cents >= 0))),
    CONSTRAINT items_price_cents_check CHECK (((price_cents IS NULL) OR (price_cents >= 0))),
    CONSTRAINT items_state_check CHECK ((state = ANY (ARRAY['new'::text, 'kept'::text, 'owned'::text, 'found'::text, 'removed'::text])))
);

--
-- Name: learned_taste; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learned_taste (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    feature_key text NOT NULL,
    statement text NOT NULL,
    direction text NOT NULL,
    alpha double precision DEFAULT 1 NOT NULL,
    beta double precision DEFAULT 1 NOT NULL,
    n_eff double precision DEFAULT 0 NOT NULL,
    confidence double precision DEFAULT 0 NOT NULL,
    low_confidence boolean DEFAULT false NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
    override text DEFAULT 'none'::text NOT NULL,
    override_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT learned_taste_direction_check CHECK ((direction = ANY (ARRAY['+'::text, '-'::text]))),
    CONSTRAINT learned_taste_override_check CHECK ((override = ANY (ARRAY['none'::text, 'confirmed'::text, 'rejected'::text]))),
    CONSTRAINT learned_taste_status_check CHECK ((status = ANY (ARRAY['active'::text, 'fading'::text, 'expired'::text])))
);

--
-- Name: media_assets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_assets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid,
    entity_type public.media_entity_type NOT NULL,
    entity_id uuid NOT NULL,
    storage_url text NOT NULL,
    mime_type text DEFAULT 'image/jpeg'::text NOT NULL,
    width integer,
    height integer,
    sort_order integer DEFAULT 0 NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    is_generated boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: outfit_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outfit_items (
    outfit_id uuid NOT NULL,
    item_id uuid NOT NULL,
    role public.outfit_role NOT NULL
);

--
-- Name: outfits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outfits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    scenario_id uuid NOT NULL,
    outfit_number integer NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    reject_reason text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    rejection_reasons public.rejection_reason[] DEFAULT ARRAY[]::public.rejection_reason[] NOT NULL,
    tryon_signature text,
    tryon_generated_by text,
    last_updated_by text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    state text DEFAULT 'new'::text NOT NULL,
    hidden_by text,
    CONSTRAINT outfits_outfit_number_check CHECK ((outfit_number > 0)),
    CONSTRAINT outfits_state_check CHECK (((state = ANY (ARRAY['new'::text, 'kept'::text, 'hidden'::text])) AND ((hidden_by IS NULL) OR (hidden_by = ANY (ARRAY['you'::text, 'app'::text])))))
);

--
-- Name: policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid NOT NULL,
    kind public.policy_kind NOT NULL,
    status public.policy_status DEFAULT 'active'::public.policy_status NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    statement text NOT NULL,
    scenario_id uuid,
    categories public.garment_category[] DEFAULT ARRAY[]::public.garment_category[] NOT NULL,
    weather_band public.weather_mode,
    params jsonb DEFAULT '{}'::jsonb NOT NULL,
    source_quote text DEFAULT ''::text NOT NULL,
    source_key text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    scope text DEFAULT 'styling'::text NOT NULL,
    CONSTRAINT policies_scope_check CHECK ((scope = ANY (ARRAY['styling'::text, 'shopping'::text, 'tryon'::text, 'app'::text])))
);

--
-- Name: scenarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scenarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_id uuid,
    name text NOT NULL,
    slug text NOT NULL,
    icon text DEFAULT ''::text NOT NULL,
    brief text DEFAULT ''::text NOT NULL,
    weather_band public.scenario_weather_band DEFAULT 'Both'::public.scenario_weather_band NOT NULL,
    target_outfits integer DEFAULT 15 NOT NULL,
    repeat_cap integer DEFAULT 3 NOT NULL,
    sort_order integer DEFAULT 100 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT scenarios_repeat_cap_check CHECK ((repeat_cap > 0)),
    CONSTRAINT scenarios_target_outfits_check CHECK ((target_outfits > 0))
);

--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    household_id uuid NOT NULL,
    user_key text NOT NULL,
    display_name text NOT NULL,
    external_auth_id text,
    is_active boolean DEFAULT true NOT NULL,
    default_currency character(3) DEFAULT 'USD'::bpchar NOT NULL,
    repeat_cap_overall integer DEFAULT 5 NOT NULL,
    repeat_exempt_cats public.garment_category[] DEFAULT ARRAY['Shoes'::public.garment_category] NOT NULL,
    tryon_mode text DEFAULT 'off'::text NOT NULL,
    home_location text DEFAULT ''::text NOT NULL,
    sizes jsonb DEFAULT '[]'::jsonb NOT NULL,
    brands jsonb DEFAULT '[]'::jsonb NOT NULL,
    budget_rules jsonb DEFAULT '[]'::jsonb NOT NULL,
    profile jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_repeat_cap_overall_check CHECK ((repeat_cap_overall > 0)),
    CONSTRAINT users_tryon_mode_check CHECK ((tryon_mode = ANY (ARRAY['off'::text, 'ai'::text])))
);

--
-- Name: v_metric_build_outfits; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_build_outfits AS
 WITH look_state AS (
         SELECT o.id AS output_id,
            (date_trunc('week'::text, o.created_at))::date AS week,
            r.model,
            r.prompt_version,
            o.job,
            r.trigger,
            o.user_id,
            o.source,
            o.occasion,
            o.weather,
            o.category,
            o.layer,
            o.brand,
            o.price_band,
            o.recommendation,
            o.check_flags,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'seen'::text)))) AS is_seen,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'rejected'::text)))) AS is_rejected,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'edited'::text)))) AS is_edited,
            ( SELECT fe.reasons
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'rejected'::text))
                  ORDER BY fe.created_at DESC
                 LIMIT 1) AS rej_reasons
           FROM ((public.ai_outputs o
             LEFT JOIN public.ai_runs r ON ((r.id = o.run_id)))
             LEFT JOIN public.items anchor ON ((anchor.id = o.anchor_item_id)))
          WHERE ((o.kind = 'look'::text) AND (NOT ((o.source = 'watchlist_judge'::text) AND (anchor.id IS NOT NULL) AND (anchor.state = 'removed'::text) AND (anchor.state_reason = 'Hidden'::text))))
        ), expanded AS (
         SELECT ls.output_id,
            ls.week,
            ls.model,
            ls.prompt_version,
            ls.job,
            ls.trigger,
            ls.user_id,
            ls.source,
            ls.occasion,
            ls.weather,
            ls.category,
            ls.layer,
            ls.brand,
            ls.price_band,
            ls.recommendation,
            ls.check_flags,
            ls.is_seen,
            ls.is_rejected,
            ls.is_edited,
            ls.rej_reasons,
            u.reason
           FROM (look_state ls
             LEFT JOIN LATERAL unnest(
                CASE
                    WHEN (ls.is_rejected AND (array_length(ls.rej_reasons, 1) > 0)) THEN ls.rej_reasons
                    ELSE ARRAY[NULL::text]
                END) u(reason) ON (true))
          WHERE ls.is_seen
        )
 SELECT week,
    model,
    prompt_version,
    job,
    trigger,
    user_id,
    source,
    occasion,
    weather,
    category,
    layer,
    brand,
    price_band,
    recommendation,
    check_flags,
    reason,
    (count(DISTINCT output_id))::integer AS seen_looks,
    (count(DISTINCT output_id) FILTER (WHERE is_rejected))::integer AS rejected_looks,
    (count(DISTINCT output_id) FILTER (WHERE is_edited))::integer AS edited_looks,
    round(((count(DISTINCT output_id) FILTER (WHERE is_rejected))::numeric / (NULLIF(count(DISTINCT output_id), 0))::numeric), 4) AS rejection_rate,
    round(((count(DISTINCT output_id) FILTER (WHERE is_edited))::numeric / (NULLIF(count(DISTINCT output_id), 0))::numeric), 4) AS edit_rate
   FROM expanded
  GROUP BY week, model, prompt_version, job, trigger, user_id, source, occasion, weather, category, layer, brand, price_band, recommendation, check_flags, reason;

--
-- Name: v_metric_cost_guardrail; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_cost_guardrail AS
 WITH output_flags AS (
         SELECT o.run_id,
            o.source,
            o.occasion,
            o.weather,
            o.category,
            o.layer,
            o.brand,
            o.price_band,
            o.recommendation,
            o.check_flags,
            (count(*))::integer AS total_outputs,
            (count(*) FILTER (WHERE ((NOT (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = ANY (ARRAY['rejected'::text, 'redo'::text, 'edited'::text])))))) AND (NOT ((o.kind = 'tryon_image'::text) AND (EXISTS ( SELECT 1
                   FROM public.ai_outputs o2
                  WHERE ((o2.kind = 'tryon_image'::text) AND (o2.outfit_id = o.outfit_id) AND (o2.user_id = o.user_id) AND (o2.created_at > o.created_at)))))))))::integer AS accepted_outputs
           FROM public.ai_outputs o
          GROUP BY o.run_id, o.source, o.occasion, o.weather, o.category, o.layer, o.brand, o.price_band, o.recommendation, o.check_flags
        )
 SELECT (date_trunc('week'::text, r.created_at))::date AS week,
    r.model,
    r.prompt_version,
    r.job,
    r.trigger,
    r.user_id,
    ofg.source,
    ofg.occasion,
    ofg.weather,
    ofg.category,
    ofg.layer,
    ofg.brand,
    ofg.price_band,
    ofg.recommendation,
    COALESCE(ofg.check_flags, '{}'::text[]) AS check_flags,
    NULL::text AS reason,
    (count(DISTINCT r.id))::integer AS run_count,
    (sum(r.input_tokens))::integer AS input_tokens,
    (sum(r.output_tokens))::integer AS output_tokens,
    (sum(r.thinking_tokens))::integer AS thinking_tokens,
    round(sum(r.cost_usd), 6) AS total_cost_usd,
    round((sum(r.cost_usd) / (NULLIF(count(DISTINCT r.id), 0))::numeric), 6) AS cost_per_run,
    (COALESCE(sum(ofg.accepted_outputs), (0)::bigint))::integer AS accepted_outputs,
    round((sum(r.cost_usd) / (NULLIF(COALESCE(sum(ofg.accepted_outputs), (0)::bigint), 0))::numeric), 6) AS cost_per_accepted_output
   FROM (public.ai_runs r
     LEFT JOIN output_flags ofg ON ((ofg.run_id = r.id)))
  GROUP BY ((date_trunc('week'::text, r.created_at))::date), r.model, r.prompt_version, r.job, r.trigger, r.user_id, ofg.source, ofg.occasion, ofg.weather, ofg.category, ofg.layer, ofg.brand, ofg.price_band, ofg.recommendation, COALESCE(ofg.check_flags, '{}'::text[]);

--
-- Name: v_metric_discover_shopping; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_discover_shopping AS
 WITH pick_state AS (
         SELECT o.id AS output_id,
            (date_trunc('week'::text, o.created_at))::date AS week,
            r.model,
            r.prompt_version,
            o.job,
            r.trigger,
            o.user_id,
            o.source,
            o.occasion,
            o.weather,
            o.category,
            o.layer,
            o.brand,
            o.price_band,
            o.recommendation,
            o.check_flags,
            ( SELECT (fe.new_value ->> 'result'::text)
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'link_checked'::text))
                  ORDER BY fe.created_at DESC
                 LIMIT 1) AS link_result,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'seen'::text)))) AS is_seen,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'saved'::text)))) AS is_saved,
            ((EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'bought'::text)))) OR (( SELECT fe.event
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = ANY (ARRAY['liked'::text, 'passed'::text, 'cleared'::text])))
                  ORDER BY fe.created_at DESC
                 LIMIT 1) = 'liked'::text)) AS is_kept,
            ((NOT (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'bought'::text))))) AND (( SELECT fe.event
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = ANY (ARRAY['liked'::text, 'passed'::text, 'cleared'::text])))
                  ORDER BY fe.created_at DESC
                 LIMIT 1) = 'passed'::text)) AS is_hidden,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'bought'::text)))) AS is_moved,
            NULL::text AS reason
           FROM (public.ai_outputs o
             LEFT JOIN public.ai_runs r ON ((r.id = o.run_id)))
          WHERE (o.kind = 'pick'::text)
        )
 SELECT week,
    model,
    prompt_version,
    job,
    trigger,
    user_id,
    source,
    occasion,
    weather,
    category,
    layer,
    brand,
    price_band,
    recommendation,
    check_flags,
    reason,
    (count(*) FILTER (WHERE (link_result IS NOT NULL)))::integer AS checked_count,
    (count(*) FILTER (WHERE (link_result = 'valid'::text)))::integer AS valid_count,
    (count(*) FILTER (WHERE (link_result = ANY (ARRAY['dead'::text, 'wrong_product'::text, 'price_mismatch'::text]))))::integer AS invalid_count,
    (count(*) FILTER (WHERE (link_result = 'blocked'::text)))::integer AS blocked_count,
    round(((count(*) FILTER (WHERE (link_result = ANY (ARRAY['dead'::text, 'wrong_product'::text, 'price_mismatch'::text]))))::numeric / (NULLIF(count(*) FILTER (WHERE (link_result IS NOT NULL)), 0))::numeric), 4) AS invalid_rate,
    (count(*) FILTER (WHERE is_seen))::integer AS seen_picks,
    (count(*) FILTER (WHERE (is_seen AND is_saved)))::integer AS saved_seen_picks,
    round(((count(*) FILTER (WHERE (is_seen AND is_saved)))::numeric / (NULLIF(count(*) FILTER (WHERE is_seen), 0))::numeric), 4) AS save_rate,
    (count(*) FILTER (WHERE (is_seen AND is_kept)))::integer AS kept_seen_picks,
    (count(*) FILTER (WHERE (is_seen AND is_hidden)))::integer AS hidden_seen_picks,
    (count(*) FILTER (WHERE is_moved))::integer AS moved_to_wardrobe_picks,
    round(((count(*) FILTER (WHERE (is_seen AND is_kept)))::numeric / (NULLIF(count(*) FILTER (WHERE is_seen), 0))::numeric), 4) AS keep_rate,
    round(((count(*) FILTER (WHERE (is_seen AND is_hidden)))::numeric / (NULLIF(count(*) FILTER (WHERE is_seen), 0))::numeric), 4) AS hide_rate
   FROM pick_state
  GROUP BY week, model, prompt_version, job, trigger, user_id, source, occasion, weather, category, layer, brand, price_band, recommendation, check_flags, reason;

--
-- Name: v_metric_intake_field_correction; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_intake_field_correction AS
 WITH field_rows AS (
         SELECT o.id AS output_id,
            (date_trunc('week'::text, o.created_at))::date AS week,
            r.model,
            r.prompt_version,
            o.job,
            r.trigger,
            o.user_id,
            o.source,
            o.occasion,
            o.weather,
            o.category,
            o.layer,
            o.brand,
            o.price_band,
            o.recommendation,
            o.check_flags,
            o.field_name,
            o.source_had_value,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'edited'::text)))) AS is_corrected,
            ((o.field_name = ANY (ARRAY['size'::text, 'price'::text])) AND (o.source_had_value = false) AND (NULLIF(TRIM(BOTH FROM COALESCE((o.ai_value ->> 'value'::text), ''::text)), ''::text) IS NOT NULL)) AS is_invented,
            NULL::text AS reason
           FROM (public.ai_outputs o
             LEFT JOIN public.ai_runs r ON ((r.id = o.run_id)))
          WHERE (o.kind = 'intake_field'::text)
        )
 SELECT week,
    model,
    prompt_version,
    job,
    trigger,
    user_id,
    source,
    occasion,
    weather,
    category,
    layer,
    brand,
    price_band,
    recommendation,
    check_flags,
    field_name,
    reason,
    (count(*))::integer AS filled_count,
    (count(*) FILTER (WHERE is_corrected))::integer AS corrected_count,
    round(((count(*) FILTER (WHERE is_corrected))::numeric / (NULLIF(count(*), 0))::numeric), 4) AS correction_rate,
    (count(*) FILTER (WHERE (field_name = ANY (ARRAY['size'::text, 'price'::text]))))::integer AS size_price_count,
    (count(*) FILTER (WHERE is_invented))::integer AS invented_count,
    round(((count(*) FILTER (WHERE is_invented))::numeric / (NULLIF(count(*) FILTER (WHERE ((field_name = ANY (ARRAY['size'::text, 'price'::text])) AND (source_had_value = false))), 0))::numeric), 4) AS invented_value_rate
   FROM field_rows
  GROUP BY week, model, prompt_version, job, trigger, user_id, source, occasion, weather, category, layer, brand, price_band, recommendation, check_flags, field_name, reason;

--
-- Name: v_metric_tryon; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_tryon AS
 WITH tryon_base AS (
         SELECT o.id AS output_id,
            o.outfit_id,
            o.parent_output_id,
            o.attempt_number,
            (date_trunc('week'::text, o.created_at))::date AS week,
            r.model,
            r.prompt_version,
            o.job,
            r.trigger,
            o.user_id,
            o.source,
            o.category,
            o.pattern_type,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'seen'::text)))) AS is_seen,
            (EXISTS ( SELECT 1
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'fix_requested'::text)))) AS has_fix,
            ( SELECT fe.reasons
                   FROM public.feedback_events fe
                  WHERE ((fe.output_id = o.id) AND (fe.event = 'fix_requested'::text))
                  ORDER BY fe.created_at DESC
                 LIMIT 1) AS fix_tags
           FROM (public.ai_outputs o
             LEFT JOIN public.ai_runs r ON ((r.id = o.run_id)))
          WHERE (o.kind = 'tryon_image'::text)
        ), accepted_chains AS (
         SELECT tryon_base.week,
            tryon_base.model,
            tryon_base.prompt_version,
            tryon_base.job,
            tryon_base.user_id,
            tryon_base.source,
            tryon_base.category,
            tryon_base.pattern_type,
            tryon_base.attempt_number AS attempts_to_accept
           FROM tryon_base
          WHERE (tryon_base.is_seen AND (NOT tryon_base.has_fix))
        ), output_stats AS (
         SELECT tryon_base.week,
            tryon_base.model,
            tryon_base.prompt_version,
            tryon_base.job,
            tryon_base.user_id,
            tryon_base.source,
            tryon_base.category,
            tryon_base.pattern_type,
            (count(*) FILTER (WHERE (tryon_base.is_seen AND (tryon_base.attempt_number = 1))))::integer AS first_try_seen,
            (count(*) FILTER (WHERE (tryon_base.is_seen AND (tryon_base.attempt_number = 1) AND (NOT tryon_base.has_fix))))::integer AS first_try_accepted,
            (count(*) FILTER (WHERE (tryon_base.is_seen AND (tryon_base.attempt_number > 1))))::integer AS fix_attempts_seen,
            (count(*) FILTER (WHERE (tryon_base.is_seen AND (tryon_base.attempt_number > 1) AND (NOT tryon_base.has_fix))))::integer AS fix_attempts_accepted
           FROM tryon_base
          GROUP BY tryon_base.week, tryon_base.model, tryon_base.prompt_version, tryon_base.job, tryon_base.user_id, tryon_base.source, tryon_base.category, tryon_base.pattern_type
        ), chain_stats AS (
         SELECT accepted_chains.week,
            accepted_chains.model,
            accepted_chains.prompt_version,
            accepted_chains.job,
            accepted_chains.user_id,
            accepted_chains.source,
            accepted_chains.category,
            accepted_chains.pattern_type,
            round(avg(accepted_chains.attempts_to_accept), 2) AS avg_attempts_to_accept,
            round((percentile_cont((0.9)::double precision) WITHIN GROUP (ORDER BY ((accepted_chains.attempts_to_accept)::double precision)))::numeric, 2) AS p90_attempts_to_accept
           FROM accepted_chains
          GROUP BY accepted_chains.week, accepted_chains.model, accepted_chains.prompt_version, accepted_chains.job, accepted_chains.user_id, accepted_chains.source, accepted_chains.category, accepted_chains.pattern_type
        )
 SELECT os.week,
    os.model,
    os.prompt_version,
    os.job,
    os.user_id,
    COALESCE(os.source, 'tryon'::text) AS source,
    os.category,
    os.pattern_type,
    COALESCE(os.first_try_seen, 0) AS first_try_seen,
    COALESCE(os.first_try_accepted, 0) AS first_try_accepted,
    round(((COALESCE(os.first_try_accepted, 0))::numeric / (NULLIF(os.first_try_seen, 0))::numeric), 4) AS first_try_accept_rate,
    COALESCE(os.fix_attempts_seen, 0) AS fix_attempts_seen,
    COALESCE(os.fix_attempts_accepted, 0) AS fix_attempts_accepted,
    round(((COALESCE(os.fix_attempts_accepted, 0))::numeric / (NULLIF(os.fix_attempts_seen, 0))::numeric), 4) AS fix_success_rate,
    cs.avg_attempts_to_accept,
    cs.p90_attempts_to_accept
   FROM (output_stats os
     LEFT JOIN chain_stats cs ON (((cs.week = os.week) AND (cs.model = os.model) AND (cs.prompt_version = os.prompt_version) AND (cs.job = os.job) AND (cs.user_id = os.user_id) AND (cs.source = os.source) AND (COALESCE(cs.category, ''::text) = COALESCE(os.category, ''::text)) AND (COALESCE(cs.pattern_type, ''::text) = COALESCE(os.pattern_type, ''::text)))));

--
-- Name: v_metric_tryon_runs; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_tryon_runs AS
 SELECT (date_trunc('week'::text, created_at))::date AS week,
    model,
    prompt_version,
    job,
    user_id,
    (count(*))::integer AS total_runs,
    (count(*) FILTER (WHERE (status = ANY (ARRAY['no_output'::text, 'failed'::text]))))::integer AS failed_runs,
    round(((count(*) FILTER (WHERE (status = ANY (ARRAY['no_output'::text, 'failed'::text]))))::numeric / (NULLIF(count(*), 0))::numeric), 4) AS failure_rate
   FROM public.ai_runs r
  WHERE (job = 'generate_tryon'::text)
  GROUP BY ((date_trunc('week'::text, created_at))::date), model, prompt_version, job, user_id;

--
-- Name: v_metric_tryon_tag_share; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_metric_tryon_tag_share AS
 WITH tagged AS (
         SELECT (date_trunc('week'::text, o.created_at))::date AS week,
            r.model,
            r.prompt_version,
            o.user_id,
            o.category,
            o.pattern_type,
            unnest(fe.reasons) AS tag,
            o.id AS output_id
           FROM ((public.ai_outputs o
             JOIN public.feedback_events fe ON (((fe.output_id = o.id) AND (fe.event = 'fix_requested'::text))))
             LEFT JOIN public.ai_runs r ON ((r.id = o.run_id)))
          WHERE (o.kind = 'tryon_image'::text)
        ), totals AS (
         SELECT tagged.week,
            tagged.model,
            tagged.prompt_version,
            tagged.user_id,
            tagged.category,
            tagged.pattern_type,
            (count(*))::integer AS total_tag_hits
           FROM tagged
          GROUP BY tagged.week, tagged.model, tagged.prompt_version, tagged.user_id, tagged.category, tagged.pattern_type
        )
 SELECT t.week,
    t.model,
    t.prompt_version,
    t.user_id,
    t.category,
    t.pattern_type,
    t.tag,
    (count(*))::integer AS tag_count,
    tot.total_tag_hits,
    round(((count(*))::numeric / (NULLIF(tot.total_tag_hits, 0))::numeric), 4) AS failure_share
   FROM (tagged t
     JOIN totals tot ON (((tot.week = t.week) AND (tot.model = t.model) AND (tot.prompt_version = t.prompt_version) AND (tot.user_id = t.user_id) AND (COALESCE(tot.category, ''::text) = COALESCE(t.category, ''::text)) AND (COALESCE(tot.pattern_type, ''::text) = COALESCE(t.pattern_type, ''::text)))))
  GROUP BY t.week, t.model, t.prompt_version, t.user_id, t.category, t.pattern_type, t.tag, tot.total_tag_hits;

--
-- Name: v_outfits_classified; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_outfits_classified AS
 SELECT id,
    household_id,
    user_id,
    scenario_id,
    outfit_number,
    name,
    reject_reason,
    notes,
    rejection_reasons,
    tryon_signature,
    tryon_generated_by,
    last_updated_by,
    created_at,
    updated_at,
    state,
    hidden_by,
    (EXISTS ( SELECT 1
           FROM (public.outfit_items oi
             JOIN public.items i ON ((i.id = oi.item_id)))
          WHERE ((oi.outfit_id = o.id) AND (i.state = ANY (ARRAY['new'::text, 'kept'::text, 'found'::text]))))) AS is_tentative,
    (EXISTS ( SELECT 1
           FROM (public.outfit_items oi
             JOIN public.items i ON ((i.id = oi.item_id)))
          WHERE ((oi.outfit_id = o.id) AND (i.state = 'removed'::text)))) AS is_broken,
    ((state <> 'hidden'::text) AND (NOT (EXISTS ( SELECT 1
           FROM (public.outfit_items oi
             JOIN public.items i ON ((i.id = oi.item_id)))
          WHERE ((oi.outfit_id = o.id) AND (i.state <> 'owned'::text)))))) AS is_live
   FROM public.outfits o;

--
-- Name: v_private_tryon_eval_cases; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_private_tryon_eval_cases AS
 SELECT o.id AS output_id,
    o.household_id,
    o.user_id,
    o.outfit_id,
    o.parent_output_id,
    o.attempt_number,
    (o.ai_value ->> 'mediaAssetId'::text) AS media_asset_id,
    (o.ai_value ->> 'objectKey'::text) AS object_key,
    o.category,
    o.pattern_type,
    r.model,
    r.prompt_version,
        CASE
            WHEN (EXISTS ( SELECT 1
               FROM public.feedback_events fe
              WHERE ((fe.output_id = o.id) AND (fe.event = 'fix_requested'::text)))) THEN 'fail'::text
            ELSE 'pass'::text
        END AS human_grade,
    ( SELECT fe.reasons
           FROM public.feedback_events fe
          WHERE ((fe.output_id = o.id) AND (fe.event = 'fix_requested'::text))
          ORDER BY fe.created_at DESC
         LIMIT 1) AS fix_tags,
    ( SELECT (fe.new_value ->> 'note'::text)
           FROM public.feedback_events fe
          WHERE ((fe.output_id = o.id) AND (fe.event = 'fix_requested'::text))
          ORDER BY fe.created_at DESC
         LIMIT 1) AS fix_note,
    o.created_at
   FROM (public.ai_outputs o
     LEFT JOIN public.ai_runs r ON ((r.id = o.run_id)))
  WHERE (o.kind = 'tryon_image'::text);

--
-- Name: activity_log activity_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_log
    ADD CONSTRAINT activity_log_pkey PRIMARY KEY (id);

--
-- Name: ai_outputs ai_outputs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_pkey PRIMARY KEY (id);

--
-- Name: ai_runs ai_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_runs
    ADD CONSTRAINT ai_runs_pkey PRIMARY KEY (id);

--
-- Name: eval_cases eval_cases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_cases
    ADD CONSTRAINT eval_cases_pkey PRIMARY KEY (id);

--
-- Name: feedback_events feedback_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feedback_events
    ADD CONSTRAINT feedback_events_pkey PRIMARY KEY (id);

--
-- Name: households households_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.households
    ADD CONSTRAINT households_pkey PRIMARY KEY (id);

--
-- Name: inspirations inspirations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inspirations
    ADD CONSTRAINT inspirations_pkey PRIMARY KEY (id);

--
-- Name: item_owners item_owners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_owners
    ADD CONSTRAINT item_owners_pkey PRIMARY KEY (item_id, user_id);

--
-- Name: item_scenarios item_scenarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_scenarios
    ADD CONSTRAINT item_scenarios_pkey PRIMARY KEY (item_id, scenario_id);

--
-- Name: items items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items
    ADD CONSTRAINT items_pkey PRIMARY KEY (id);

--
-- Name: learned_taste learned_taste_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learned_taste
    ADD CONSTRAINT learned_taste_pkey PRIMARY KEY (id);

--
-- Name: media_assets media_assets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_pkey PRIMARY KEY (id);

--
-- Name: outfit_items outfit_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfit_items
    ADD CONSTRAINT outfit_items_pkey PRIMARY KEY (outfit_id, role, item_id);

--
-- Name: outfits outfits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfits
    ADD CONSTRAINT outfits_pkey PRIMARY KEY (id);

--
-- Name: outfits outfits_user_id_outfit_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfits
    ADD CONSTRAINT outfits_user_id_outfit_number_key UNIQUE (user_id, outfit_number);

--
-- Name: policies policies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_pkey PRIMARY KEY (id);

--
-- Name: scenarios scenarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scenarios
    ADD CONSTRAINT scenarios_pkey PRIMARY KEY (id);

--
-- Name: users users_external_auth_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_external_auth_id_key UNIQUE (external_auth_id);

--
-- Name: users users_household_id_user_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_household_id_user_key_key UNIQUE (household_id, user_key);

--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

--
-- Name: idx_activity_agent_runs; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_agent_runs ON public.activity_log USING btree (user_id, job_name, created_at DESC) WHERE (kind = 'agent_run'::public.activity_kind);

--
-- Name: idx_activity_open_q; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_activity_open_q ON public.activity_log USING btree (user_id, created_at DESC) WHERE ((kind = 'question'::public.activity_kind) AND (status = 'open'::public.activity_status));

--
-- Name: idx_ai_outputs_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_outputs_item ON public.ai_outputs USING btree (item_id, kind, input_hash);

--
-- Name: idx_ai_outputs_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_outputs_lookup ON public.ai_outputs USING btree (household_id, user_id, kind, source, created_at DESC);

--
-- Name: idx_ai_outputs_outfit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_outputs_outfit ON public.ai_outputs USING btree (outfit_id, kind);

--
-- Name: idx_ai_runs_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_runs_lookup ON public.ai_runs USING btree (household_id, user_id, job, created_at DESC);

--
-- Name: idx_eval_cases_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_eval_cases_lookup ON public.eval_cases USING btree (household_id, job, status, is_holdout);

--
-- Name: idx_feedback_events_output; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_feedback_events_output ON public.feedback_events USING btree (output_id, event, created_at DESC);

--
-- Name: idx_inspirations_photo_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inspirations_photo_hash ON public.inspirations USING btree (household_id, user_id, photo_hash);

--
-- Name: idx_inspirations_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inspirations_user ON public.inspirations USING btree (household_id, user_id, created_at DESC);

--
-- Name: idx_items_order_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_items_order_ref ON public.items USING btree (household_id, order_ref) WHERE (order_ref IS NOT NULL);

--
-- Name: idx_items_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_items_state ON public.items USING btree (household_id, state);

--
-- Name: idx_items_url; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_items_url ON public.items USING btree (household_id, product_url) WHERE (product_url IS NOT NULL);

--
-- Name: idx_learned_taste_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_learned_taste_user_status ON public.learned_taste USING btree (household_id, user_id, status);

--
-- Name: idx_media_entity_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_entity_order ON public.media_assets USING btree (entity_type, entity_id, sort_order);

--
-- Name: idx_outfit_items_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outfit_items_item ON public.outfit_items USING btree (item_id);

--
-- Name: idx_outfits_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outfits_state ON public.outfits USING btree (household_id, user_id, state);

--
-- Name: idx_policies_hard_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_policies_hard_active ON public.policies USING btree (user_id, kind) WHERE ((kind = ANY (ARRAY['must'::public.policy_kind, 'limit'::public.policy_kind])) AND (status = ANY (ARRAY['active'::public.policy_status, 'proposed'::public.policy_status])));

--
-- Name: idx_policies_pref_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_policies_pref_active ON public.policies USING btree (user_id) WHERE ((kind = 'preference'::public.policy_kind) AND (status = 'active'::public.policy_status));

--
-- Name: uq_eval_cases_source_output_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_eval_cases_source_output_kind ON public.eval_cases USING btree (household_id, source_output_id, source_kind) WHERE (source_output_id IS NOT NULL);

--
-- Name: uq_feedback_seen_once; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_feedback_seen_once ON public.feedback_events USING btree (output_id, user_id) WHERE (event = 'seen'::text);

--
-- Name: uq_learned_taste_user_feature; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_learned_taste_user_feature ON public.learned_taste USING btree (household_id, user_id, feature_key);

--
-- Name: uq_scenarios_owner_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_scenarios_owner_slug ON public.scenarios USING btree (household_id, COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);

--
-- Name: activity_log activity_log_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_log
    ADD CONSTRAINT activity_log_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: activity_log activity_log_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_log
    ADD CONSTRAINT activity_log_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE SET NULL;

--
-- Name: activity_log activity_log_outfit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_log
    ADD CONSTRAINT activity_log_outfit_id_fkey FOREIGN KEY (outfit_id) REFERENCES public.outfits(id) ON DELETE SET NULL;

--
-- Name: activity_log activity_log_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_log
    ADD CONSTRAINT activity_log_policy_id_fkey FOREIGN KEY (policy_id) REFERENCES public.policies(id) ON DELETE SET NULL;

--
-- Name: activity_log activity_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_log
    ADD CONSTRAINT activity_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: ai_outputs ai_outputs_anchor_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_anchor_item_id_fkey FOREIGN KEY (anchor_item_id) REFERENCES public.items(id) ON DELETE SET NULL;

--
-- Name: ai_outputs ai_outputs_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: ai_outputs ai_outputs_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE SET NULL;

--
-- Name: ai_outputs ai_outputs_outfit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_outfit_id_fkey FOREIGN KEY (outfit_id) REFERENCES public.outfits(id) ON DELETE SET NULL;

--
-- Name: ai_outputs ai_outputs_parent_output_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_parent_output_id_fkey FOREIGN KEY (parent_output_id) REFERENCES public.ai_outputs(id) ON DELETE SET NULL;

--
-- Name: ai_outputs ai_outputs_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.ai_runs(id) ON DELETE SET NULL;

--
-- Name: ai_outputs ai_outputs_superseded_by_output_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_superseded_by_output_id_fkey FOREIGN KEY (superseded_by_output_id) REFERENCES public.ai_outputs(id) ON DELETE SET NULL;

--
-- Name: ai_outputs ai_outputs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_outputs
    ADD CONSTRAINT ai_outputs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: ai_runs ai_runs_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_runs
    ADD CONSTRAINT ai_runs_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: ai_runs ai_runs_parent_output_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_runs
    ADD CONSTRAINT ai_runs_parent_output_id_fkey FOREIGN KEY (parent_output_id) REFERENCES public.ai_outputs(id) ON DELETE SET NULL;

--
-- Name: ai_runs ai_runs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_runs
    ADD CONSTRAINT ai_runs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: eval_cases eval_cases_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_cases
    ADD CONSTRAINT eval_cases_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: eval_cases eval_cases_source_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_cases
    ADD CONSTRAINT eval_cases_source_event_id_fkey FOREIGN KEY (source_event_id) REFERENCES public.feedback_events(id) ON DELETE SET NULL;

--
-- Name: eval_cases eval_cases_source_output_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_cases
    ADD CONSTRAINT eval_cases_source_output_id_fkey FOREIGN KEY (source_output_id) REFERENCES public.ai_outputs(id) ON DELETE SET NULL;

--
-- Name: eval_cases eval_cases_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_cases
    ADD CONSTRAINT eval_cases_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: feedback_events feedback_events_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feedback_events
    ADD CONSTRAINT feedback_events_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: feedback_events feedback_events_output_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feedback_events
    ADD CONSTRAINT feedback_events_output_id_fkey FOREIGN KEY (output_id) REFERENCES public.ai_outputs(id) ON DELETE CASCADE;

--
-- Name: feedback_events feedback_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feedback_events
    ADD CONSTRAINT feedback_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: inspirations inspirations_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inspirations
    ADD CONSTRAINT inspirations_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: inspirations inspirations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inspirations
    ADD CONSTRAINT inspirations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: item_owners item_owners_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_owners
    ADD CONSTRAINT item_owners_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE;

--
-- Name: item_owners item_owners_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_owners
    ADD CONSTRAINT item_owners_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: item_scenarios item_scenarios_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_scenarios
    ADD CONSTRAINT item_scenarios_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE;

--
-- Name: item_scenarios item_scenarios_scenario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.item_scenarios
    ADD CONSTRAINT item_scenarios_scenario_id_fkey FOREIGN KEY (scenario_id) REFERENCES public.scenarios(id) ON DELETE CASCADE;

--
-- Name: items items_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items
    ADD CONSTRAINT items_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: items items_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items
    ADD CONSTRAINT items_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: learned_taste learned_taste_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learned_taste
    ADD CONSTRAINT learned_taste_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: learned_taste learned_taste_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learned_taste
    ADD CONSTRAINT learned_taste_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: media_assets media_assets_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: media_assets media_assets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: outfit_items outfit_items_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfit_items
    ADD CONSTRAINT outfit_items_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE RESTRICT;

--
-- Name: outfit_items outfit_items_outfit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfit_items
    ADD CONSTRAINT outfit_items_outfit_id_fkey FOREIGN KEY (outfit_id) REFERENCES public.outfits(id) ON DELETE CASCADE;

--
-- Name: outfits outfits_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfits
    ADD CONSTRAINT outfits_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: outfits outfits_scenario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfits
    ADD CONSTRAINT outfits_scenario_id_fkey FOREIGN KEY (scenario_id) REFERENCES public.scenarios(id) ON DELETE RESTRICT;

--
-- Name: outfits outfits_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outfits
    ADD CONSTRAINT outfits_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: policies policies_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: policies policies_scenario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_scenario_id_fkey FOREIGN KEY (scenario_id) REFERENCES public.scenarios(id) ON DELETE SET NULL;

--
-- Name: policies policies_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.policies
    ADD CONSTRAINT policies_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: scenarios scenarios_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scenarios
    ADD CONSTRAINT scenarios_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: scenarios scenarios_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scenarios
    ADD CONSTRAINT scenarios_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: users users_household_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_household_id_fkey FOREIGN KEY (household_id) REFERENCES public.households(id) ON DELETE CASCADE;

--
-- Name: activity_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_outputs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_outputs ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_outputs ai_outputs_household_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_outputs_household_isolation ON public.ai_outputs USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid)) WITH CHECK ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: ai_outputs ai_outputs_tenant; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_outputs_tenant ON public.ai_outputs USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: ai_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_runs ai_runs_household_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_runs_household_isolation ON public.ai_runs USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid)) WITH CHECK ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: ai_runs ai_runs_tenant; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ai_runs_tenant ON public.ai_runs USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: eval_cases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.eval_cases ENABLE ROW LEVEL SECURITY;

--
-- Name: eval_cases eval_cases_household_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eval_cases_household_isolation ON public.eval_cases USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid)) WITH CHECK ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: feedback_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feedback_events ENABLE ROW LEVEL SECURITY;

--
-- Name: feedback_events feedback_events_household_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY feedback_events_household_isolation ON public.feedback_events USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid)) WITH CHECK ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: feedback_events feedback_events_tenant; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY feedback_events_tenant ON public.feedback_events USING ((household_id = (NULLIF(current_setting('app.household_id'::text, true), ''::text))::uuid));

--
-- Name: items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;

--
-- Name: learned_taste; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.learned_taste ENABLE ROW LEVEL SECURITY;

--
-- Name: media_assets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;

--
-- Name: outfits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.outfits ENABLE ROW LEVEL SECURITY;

--
-- Name: policies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.policies ENABLE ROW LEVEL SECURITY;

--
-- Name: activity_log rls_household_activity_log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_activity_log ON public.activity_log USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: items rls_household_items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_items ON public.items USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: media_assets rls_household_media_assets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_media_assets ON public.media_assets USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: outfits rls_household_outfits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_outfits ON public.outfits USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: policies rls_household_policies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_policies ON public.policies USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: scenarios rls_household_scenarios; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_scenarios ON public.scenarios USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: users rls_household_users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_household_users ON public.users USING ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: learned_taste rls_learned_taste_household; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_learned_taste_household ON public.learned_taste USING ((household_id = (current_setting('app.household_id'::text, true))::uuid)) WITH CHECK ((household_id = (current_setting('app.household_id'::text, true))::uuid));

--
-- Name: activity_log rls_owner_activity_log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_owner_activity_log ON public.activity_log USING ((user_id = (current_setting('app.user_id'::text, true))::uuid));

--
-- Name: outfits rls_owner_outfits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_owner_outfits ON public.outfits USING ((user_id = (current_setting('app.user_id'::text, true))::uuid));

--
-- Name: policies rls_owner_policies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_owner_policies ON public.policies USING ((user_id = (current_setting('app.user_id'::text, true))::uuid));

--
-- Name: items rls_scope_items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_scope_items ON public.items USING (((user_id IS NULL) OR (user_id = (current_setting('app.user_id'::text, true))::uuid) OR (EXISTS ( SELECT 1
   FROM public.item_owners o
  WHERE ((o.item_id = items.id) AND (o.user_id = (current_setting('app.user_id'::text, true))::uuid))))));

--
-- Name: scenarios rls_scope_scenarios; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_scope_scenarios ON public.scenarios USING (((user_id IS NULL) OR (user_id = (current_setting('app.user_id'::text, true))::uuid)));

--
-- Name: scenarios; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.scenarios ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--
