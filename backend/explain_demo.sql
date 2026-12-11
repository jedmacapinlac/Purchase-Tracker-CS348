-- Index benchmark for the demo video. Needs the 500k-row test database:
--   cd backend && psql -d purchase_tracker_bench     then     \i explain_demo.sql
--
-- Each feature runs twice under EXPLAIN ANALYZE: with the indexes, and after dropping them
-- inside a transaction that is rolled back (DDL is transactional in Postgres, so nothing is lost).
-- Instead of printing whole query plans, it prints one summary table, one row per index,
-- in the same order as schema.sql. The report queries are the report's purchase list with
-- the filter values filled in (what GET /report runs once the plan is built from real values).
\pset pager off
\set QUIET on

-- Guard: on the small real database every plan is a seq scan and the times are noise.
SELECT current_database() = 'purchase_tracker_bench' AS is_bench \gset
\if :is_bench

-- The report query with one extra filter added to a one-month date range.
CREATE OR REPLACE FUNCTION pg_temp.report(extra text) RETURNS text LANGUAGE sql AS $$
  SELECT 'SELECT p.id, p.purchase_date, p.amount, p.description, s.name AS store, c.name AS category
          FROM purchases p
          JOIN stores s ON s.id = p.store_id
          JOIN categories c ON c.id = p.category_id
          WHERE p.purchase_date BETWEEN DATE ''2025-10-01'' AND DATE ''2025-10-31'' ' || extra || '
          ORDER BY p.purchase_date DESC, p.id DESC'
$$;

-- Runs EXPLAIN ANALYZE on q. Returns the execution time, and whether the plan used the index
-- named idx or read the whole purchases table.
CREATE OR REPLACE FUNCTION pg_temp.measure(q text, idx text, OUT ms numeric, OUT how text)
LANGUAGE plpgsql AS $$
DECLARE
  raw json;
  plan jsonb;
BEGIN
  EXECUTE 'EXPLAIN (ANALYZE, FORMAT JSON) ' || q INTO raw;
  plan := raw::jsonb;
  ms := round((plan->0->>'Execution Time')::numeric, 2);
  how := CASE
    WHEN jsonb_path_exists(plan, '$.** ? (@."Index Name" == $i)', jsonb_build_object('i', idx))
      THEN 'uses index'
    WHEN jsonb_path_exists(plan, '$.** ? (@."Relation Name" == "purchases" && @."Node Type" like_regex "Seq Scan")')
      THEN 'reads whole table'
    ELSE '' END;
END $$;

-- Each report row measures ONE index on its own: the other two report indexes are dropped
-- (rolled back), so the table shows what that index alone adds. With all three present,
-- Postgres picks whichever it estimates is cheapest, which can hide an index's own effect.

-- Warm-up: read the table and indexes once so a cold cache doesn't skew the first timing.
\o /dev/null
SELECT count(*) FROM purchases;
SELECT count(*) FROM purchase_tags;
SELECT pg_temp.measure(pg_temp.report(''), 'purchases_date_idx');
BEGIN;
DROP INDEX purchases_date_idx, purchases_store_date_idx;
SELECT pg_temp.measure(pg_temp.report('AND p.category_id = 3'), 'purchases_category_date_idx');
ROLLBACK;
BEGIN;
DROP INDEX purchases_date_idx, purchases_category_date_idx;
SELECT pg_temp.measure(pg_temp.report('AND p.store_id = 7'), 'purchases_store_date_idx');
ROLLBACK;
\o

-- Reports, WITH ONLY the index being measured.
BEGIN;
DROP INDEX purchases_category_date_idx, purchases_store_date_idx;
SELECT * FROM pg_temp.measure(pg_temp.report(''), 'purchases_date_idx') \gset date_with_
ROLLBACK;
BEGIN;
DROP INDEX purchases_date_idx, purchases_store_date_idx;
SELECT * FROM pg_temp.measure(pg_temp.report('AND p.category_id = 3'), 'purchases_category_date_idx') \gset cat_with_
ROLLBACK;
BEGIN;
DROP INDEX purchases_date_idx, purchases_category_date_idx;
SELECT * FROM pg_temp.measure(pg_temp.report('AND p.store_id = 7'), 'purchases_store_date_idx') \gset store_with_
ROLLBACK;

-- Reports, WITHOUT any of the three (dropped, then rolled back).
BEGIN;
DROP INDEX purchases_date_idx, purchases_category_date_idx, purchases_store_date_idx;
SELECT * FROM pg_temp.measure(pg_temp.report(''), 'purchases_date_idx') \gset date_without_
SELECT * FROM pg_temp.measure(pg_temp.report('AND p.category_id = 3'), 'purchases_category_date_idx') \gset cat_without_
SELECT * FROM pg_temp.measure(pg_temp.report('AND p.store_id = 7'), 'purchases_store_date_idx') \gset store_without_
ROLLBACK;

-- Deleting a tag used on 100 purchases. The cascade has to find the tag's rows in purchase_tags.
-- The test tag is added and deleted inside a transaction that is rolled back.
BEGIN;
INSERT INTO tags (name) VALUES ('demo-rare-tag') RETURNING id AS tag_id \gset
INSERT INTO purchase_tags SELECT id, :tag_id FROM purchases WHERE id % 5000 = 0;
SELECT * FROM pg_temp.measure('DELETE FROM tags WHERE id = ' || :tag_id, 'purchase_tags_tag_idx') \gset tag_with_
ROLLBACK;
BEGIN;
INSERT INTO tags (name) VALUES ('demo-rare-tag') RETURNING id AS tag_id \gset
INSERT INTO purchase_tags SELECT id, :tag_id FROM purchases WHERE id % 5000 = 0;
DROP INDEX purchase_tags_tag_idx;
SELECT * FROM pg_temp.measure('DELETE FROM tags WHERE id = ' || :tag_id, 'purchase_tags_tag_idx') \gset tag_without_
ROLLBACK;

\echo ''
\echo 'EXPLAIN ANALYZE on 500,000 purchases. Each index is tested alone, then with no index.'
\echo 'Indexes are dropped inside transactions that are rolled back, so nothing is lost.'
\echo ''
SELECT idx AS "Index (schema.sql order)",
       feature AS "Speeds up",
       w || ' ms' || CASE WHEN wh <> '' THEN ', ' || wh ELSE '' END AS "With only this index",
       wo || ' ms' || CASE WHEN woh <> '' THEN ', ' || woh ELSE '' END AS "With no index",
       round(wo / greatest(w, 0.01)) || 'x' AS "Faster"
FROM (VALUES
  (1, 'purchases_date_idx',          'Report: dates only',       :date_with_ms,  :'date_with_how',  :date_without_ms,  :'date_without_how'),
  (2, 'purchases_category_date_idx', 'Report: category + dates', :cat_with_ms,   :'cat_with_how',   :cat_without_ms,   :'cat_without_how'),
  (3, 'purchases_store_date_idx',    'Report: store + dates',    :store_with_ms, :'store_with_how', :store_without_ms, :'store_without_how'),
  (4, 'purchase_tags_tag_idx',       'Deleting a tag',           :tag_with_ms,   '',                :tag_without_ms,   '')
) AS v(n, idx, feature, w, wh, wo, woh)
ORDER BY n;

\else
\echo 'WRONG DATABASE: this demo needs the 500k-row test data.'
\echo 'Type \\q, then run:  psql -d purchase_tracker_bench   (from the backend folder)'
\endif
\set QUIET off
