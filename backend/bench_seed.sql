-- Index demo data: ~500k purchases so index vs. sequential scan is visible.
-- Load into a SEPARATE database so the real demo data (and its report numbers) stay untouched:
--   createdb purchase_tracker_bench
--   psql -d purchase_tracker_bench -f schema.sql -f bench_seed.sql
-- (schema.sql creates the indexes first; explain_demo.sql drops them inside a rolled-back transaction.)

INSERT INTO categories (name) SELECT 'Category ' || g FROM generate_series(1, 20) g;
INSERT INTO stores (name, location) SELECT 'Store ' || g, 'City ' || (g % 10) FROM generate_series(1, 50) g;
INSERT INTO tags (name) SELECT 'tag' || g FROM generate_series(1, 10) g;

-- Deterministic pseudo-random data (setseed) spread over 2016-2026.
SELECT setseed(0.42);
INSERT INTO purchases (purchase_date, amount, description, store_id, category_id)
SELECT DATE '2016-01-01' + (random() * 3950)::int,
       round((random() * 200)::numeric, 2),
       'bench purchase ' || g,
       1 + (random() * 49)::int,
       1 + (random() * 19)::int
FROM generate_series(1, 500000) g;

-- 0-2 random tags per purchase (ON CONFLICT covers the rare duplicate pair).
INSERT INTO purchase_tags (purchase_id, tag_id)
SELECT p.id, 1 + (random() * 9)::int FROM purchases p WHERE random() < 0.6
ON CONFLICT DO NOTHING;

-- A real app adds purchases over time, so they end up stored roughly in date order.
-- The random dates above don't, so sort the table by date to match.
CLUSTER purchases USING purchases_date_idx;

ANALYZE;
