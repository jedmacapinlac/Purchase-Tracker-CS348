-- Run against purchase_tracker_bench:  psql -d purchase_tracker_bench -f explain_demo.sql
-- The query is the report's purchase list with category 3 and a one-month date range filled in
-- (this is what GET /report sends once the plan is built from the actual parameter values).

\echo '=== 1. WITH indexes ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.purchase_date, p.amount, p.description, s.name AS store, c.name AS category
FROM purchases p
JOIN stores s ON s.id = p.store_id
JOIN categories c ON c.id = p.category_id
WHERE p.purchase_date >= DATE '2025-10-01' AND p.purchase_date <= DATE '2025-10-31'
  AND p.category_id = 3
ORDER BY p.purchase_date DESC, p.id DESC;

\echo '=== 2. WITHOUT the report indexes (rolled back afterwards) ==='
BEGIN;
DROP INDEX purchases_date_idx, purchases_category_date_idx, purchases_store_date_idx;
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.purchase_date, p.amount, p.description, s.name AS store, c.name AS category
FROM purchases p
JOIN stores s ON s.id = p.store_id
JOIN categories c ON c.id = p.category_id
WHERE p.purchase_date >= DATE '2025-10-01' AND p.purchase_date <= DATE '2025-10-31'
  AND p.category_id = 3
ORDER BY p.purchase_date DESC, p.id DESC;
ROLLBACK;  -- DDL is transactional in Postgres, so the indexes come back.

\echo '=== 3. Deleting a tag: cascade lookup on purchase_tags.tag_id, with and without its index ==='
BEGIN;
EXPLAIN (ANALYZE) DELETE FROM tags WHERE id = 3;
ROLLBACK;
BEGIN;
DROP INDEX purchase_tags_tag_idx;
EXPLAIN (ANALYZE) DELETE FROM tags WHERE id = 3;
ROLLBACK;
