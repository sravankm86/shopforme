-- schema/migrations/one_row_per_occasion.sql
-- Audit step 3 (Jan 1, his "Write step 3"): one row per occasion. Old standing occasions that were split by weather
-- ("Cold, outdoors", "Hot, outing", "Warm, everyday outing" -> Outings; "Hot, events", "Cold, house parties" -> Events;
-- "At home" -> Home) become one row each, as the Settings page already shows them.
--
-- What it changes, per profile and group:
--   * keeps the row with the lowest sort order, renamed to the group name, weather Both, slug from the name;
--   * its description lists each old row's description, labelled with the old name;
--   * its repeat limit is the old limits added up, capped at the profile's overall limit (so nothing changes in practice);
--   * outfits, item occasion tags, rules and inspirations that pointed at the other rows point at the kept row;
--   * the other rows are turned off (is_active false, archived_at now) and point at the kept row (maps_to_id).
-- Nothing is deleted. Run it once, before the merge; running it again changes nothing.

BEGIN;

CREATE TEMP TABLE occ_map ON COMMIT DROP AS
WITH labelled AS (
  SELECT s.*,
         CASE lower(trim(s.name))
           WHEN 'at home' THEN 'Home'
           WHEN 'cold, outdoors' THEN 'Outings'
           WHEN 'hot, outing' THEN 'Outings'
           WHEN 'warm, everyday outing' THEN 'Outings'
           WHEN 'hot, events' THEN 'Events'
           WHEN 'cold, house parties' THEN 'Events'
         END AS label
  FROM scenarios s
  WHERE s.is_active AND s.kind = 'Standing'
),
ranked AS (
  SELECT l.*, first_value(l.id) OVER (PARTITION BY l.household_id, l.user_id, l.label ORDER BY l.sort_order, l.id) AS keep_id
  FROM labelled l
  WHERE l.label IS NOT NULL
)
SELECT id, keep_id, label, household_id, user_id, name, brief, repeat_cap, sort_order FROM ranked;

-- The kept row: name, slug, weather, description and repeat limit.
UPDATE scenarios k SET
  name = m.label,
  slug = CASE WHEN EXISTS (
           SELECT 1 FROM scenarios x
           WHERE x.household_id = k.household_id AND x.user_id IS NOT DISTINCT FROM k.user_id
             AND x.slug = lower(m.label) AND x.id <> k.id)
         THEN k.slug ELSE lower(m.label) END,
  weather_band = 'Both',
  brief = g.brief,
  repeat_cap = LEAST(g.cap_sum, COALESCE(u.repeat_cap_overall, g.cap_sum)),
  updated_at = now()
FROM (SELECT DISTINCT keep_id, label FROM occ_map) m
JOIN (
  SELECT keep_id,
         COALESCE(string_agg(CASE WHEN count_rows > 1 THEN name || ': ' || brief ELSE brief END, E'\n' ORDER BY sort_order) FILTER (WHERE brief <> ''), '') AS brief,
         sum(repeat_cap) AS cap_sum
  FROM (SELECT *, count(*) OVER (PARTITION BY keep_id) AS count_rows FROM occ_map) t
  GROUP BY keep_id
) g ON g.keep_id = m.keep_id
LEFT JOIN scenarios ks ON ks.id = m.keep_id
LEFT JOIN users u ON u.id = ks.user_id
WHERE k.id = m.keep_id;

-- Point everything at the kept row.
UPDATE outfits o SET scenario_id = m.keep_id, updated_at = now()
FROM occ_map m WHERE o.scenario_id = m.id AND m.id <> m.keep_id;

INSERT INTO item_scenarios (item_id, scenario_id)
SELECT DISTINCT isc.item_id, m.keep_id FROM item_scenarios isc JOIN occ_map m ON m.id = isc.scenario_id AND m.id <> m.keep_id
ON CONFLICT DO NOTHING;
DELETE FROM item_scenarios isc USING occ_map m WHERE isc.scenario_id = m.id AND m.id <> m.keep_id;

UPDATE policies p SET scenario_id = m.keep_id, updated_at = now()
FROM occ_map m WHERE p.scenario_id = m.id AND m.id <> m.keep_id;

UPDATE inspirations i SET scenario_ids = (
  SELECT COALESCE(array_agg(DISTINCT COALESCE(m.keep_id, x)), '{}')
  FROM unnest(i.scenario_ids) AS x LEFT JOIN occ_map m ON m.id = x
)
WHERE i.scenario_ids && (SELECT array_agg(id) FROM occ_map WHERE id <> keep_id);

-- Turn the other rows off, pointing at the kept row.
UPDATE scenarios s SET is_active = false, archived_at = now(), maps_to_id = m.keep_id, updated_at = now()
FROM occ_map m WHERE s.id = m.id AND m.id <> m.keep_id;

COMMIT;

-- Check afterwards (should list one active row per occasion per profile):
-- SELECT user_id, name, slug, weather_band, repeat_cap FROM scenarios WHERE is_active ORDER BY user_id, sort_order;
