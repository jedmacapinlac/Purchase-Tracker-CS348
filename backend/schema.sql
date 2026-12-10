DROP TABLE IF EXISTS purchase_tags, purchases, tags, stores, categories CASCADE;

CREATE TABLE categories (
    id   SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE stores (
    id       SERIAL PRIMARY KEY,
    name     TEXT NOT NULL UNIQUE,
    location TEXT
);

-- Case-insensitive uniqueness so "Target" and "target" can't both be added from the UI.
CREATE UNIQUE INDEX categories_name_ci ON categories (lower(name));
CREATE UNIQUE INDEX stores_name_ci ON stores (lower(name));

CREATE TABLE tags (
    id   SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE UNIQUE INDEX tags_name_ci ON tags (lower(name));

CREATE TABLE purchases (
    id            SERIAL PRIMARY KEY,
    purchase_date DATE NOT NULL,
    amount        NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    description   TEXT,
    store_id      INT NOT NULL REFERENCES stores(id),
    category_id   INT NOT NULL REFERENCES categories(id)
);

CREATE TABLE purchase_tags (
    purchase_id INT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    tag_id      INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (purchase_id, tag_id)
);

-- ---------- Indexes (Stage 3) ----------
-- Postgres does not index foreign-key columns automatically, and the report filters on them.
-- Each index below names the query / feature it exists for. See README "Indexes".

-- GET /report with only a date range; also the Purchases page ORDER BY purchase_date DESC.
CREATE INDEX purchases_date_idx ON purchases (purchase_date);

-- GET /report filtered by category (+ date range); Manage page category counts;
-- _delete_unused('categories'); FK check when a category is deleted.
CREATE INDEX purchases_category_date_idx ON purchases (category_id, purchase_date);

-- GET /report filtered by store (+ date range); Manage page store counts;
-- _delete_unused('stores'); FK check when a store is deleted.
CREATE INDEX purchases_store_date_idx ON purchases (store_id, purchase_date);

-- DELETE /tags/{id} (cascade to links), Manage page tag counts, FK check on tags.
-- Lookups by purchase_id are already covered by the (purchase_id, tag_id) primary key.
CREATE INDEX purchase_tags_tag_idx ON purchase_tags (tag_id);
