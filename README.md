# Purchase Tracker (CS348 Semester Project)

Personal spending tracker. Stack: Python FastAPI, PostgreSQL (psycopg 3), React + TypeScript (Vite).

## Run it

```bash
# 1. Database
brew services start postgresql@17
createdb purchase_tracker
psql -d purchase_tracker -f backend/schema.sql -f backend/seed.sql

# 2. Backend (port 8001; 8000 was taken on the dev machine)
cd backend
python3.13 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --port 8001

# 3. Frontend (http://localhost:5173)
cd frontend && npm install && npm run dev
```

Override the DB with `DATABASE_URL` and the API address with `VITE_API_URL`.

## Database design

| Table | Primary key | Foreign keys | Notes |
|---|---|---|---|
| categories | id | | name UNIQUE |
| stores | id | | name UNIQUE, location |
| tags | id | | name UNIQUE |
| purchases | id | store_id -> stores, category_id -> categories | amount CHECK >= 0 |
| purchase_tags | (purchase_id, tag_id) | purchase_id -> purchases (ON DELETE CASCADE), tag_id -> tags (ON DELETE CASCADE) | many-to-many |

## Stage 3

**Code:** https://github.com/jedmacapinlac/Purchase-Tracker-CS348 (runs locally, see "Run it")

Changes since Stage 2: indexes added; the report runs in one REPEATABLE READ snapshot; `purchase_tags.tag_id` now cascades (fixes a delete-tag race); `stores.name` is UNIQUE; a least-privilege DB role (`roles.sql`); FastAPI can also serve the built React app.

### SQL injection protection
- Every value reaches Postgres as a bound parameter (`%s` / `%(name)s` with psycopg 3), never concatenated into SQL. The report uses a fixed WHERE clause of `(%(x)s IS NULL OR col = %(x)s)` lines.
- The one place a table/column name varies (Manage page rename/delete) takes it from a fixed `LOOKUPS` map, not from the request, and quotes it with `psycopg.sql.Identifier`.
- Pydantic types every input before SQL runs (`date`, `Decimal`, `int`, trimmed length-limited names); `?category_id=1 OR 1=1` is rejected with 422.
- Defense in depth: `roles.sql` creates `app_user` (SELECT/INSERT/UPDATE/DELETE only). Run the app as that role with `DATABASE_URL="dbname=purchase_tracker user=app_user"` and it cannot DROP or ALTER tables.

### Indexes
| Index | Queries / features that use it |
|---|---|
| `purchases_date_idx (purchase_date)` | Report filtered by date range only. The two indexes below can't serve it because the date is their second column |
| `purchases_category_date_idx (category_id, purchase_date)` | Report filtered by category (+ dates): jumps to the category, then reads only the dates needed. Also the category delete check and FK check |
| `purchases_store_date_idx (store_id, purchase_date)` | Report filtered by store (+ dates), the same way. Also the store delete check and FK check |
| `purchase_tags_tag_idx (tag_id)` | Delete tag: finds the links to cascade. The PK `(purchase_id, tag_id)` can't do this because it starts with `purchase_id` |
| `UNIQUE(name)` on categories, stores, tags | Dropdown / checkbox queries `ORDER BY name`, so they need no new index (on tables this small, Postgres may just scan and sort). The separate `lower(name)` unique indexes block duplicates like "Target" and "target" |

No index on `amount`: it is only filtered together with other conditions and a range on it alone matches most rows. `db.py` sets `plan_cache_mode=force_custom_plan` because psycopg's automatic prepared statements can switch to a generic plan, which cannot use these indexes for the report's `IS NULL OR` filters.

Measured on 500k generated rows stored in date order, like purchases added over time (`backend/bench_seed.sql`). `backend/explain_demo.sql` runs EXPLAIN ANALYZE on each feature with only that index, then with no index, and prints one summary row per index: dates-only report ~2.3 ms vs ~13 ms (a month is still ~4,000 rows, so the gain is smallest); category + dates ~0.15 ms vs ~14 ms; store + dates ~0.08 ms vs ~13 ms; deleting a tag used on 100 purchases ~0.12 ms vs ~13 ms. Each index is tested alone because with all of them present Postgres picks whichever it estimates is cheapest. On the small demo data the planner correctly ignores the indexes.

### Transactions and isolation
- Each `with pool.connection()` block is one transaction: creating or editing a purchase writes the purchase and its tags atomically; deleting a tag is one statement.
- `GET /report` runs 3 queries under `REPEATABLE READ, READ ONLY` so the summary, category totals and row list come from one snapshot. It never blocks writers and cannot fail with a serialization error.
- Writes stay at READ COMMITTED: they are protected by foreign keys, unique indexes and row locks, and SERIALIZABLE would only add retry logic.
- Known limitation: two users editing the same purchase is last-write-wins (a version column would fix it).

## Requirements

- **Requirement 1:** Purchases page. Create, edit and delete a purchase and its tags (`POST/PUT/DELETE /purchases`). Purchase and tag rows are written in one transaction.
- **Requirement 2:** Report page. Filter by date range, category, store and amount range (`GET /report`). Shows count, total, average, largest, per-category totals and the matching purchases.
- **Dynamic UI:** category, store and tag controls are loaded from `GET /categories`, `/stores`, `/tags`.

## AI Usage

**Tools used:** Claude Code in VS Code, with the Claude Sonnet 5.5 and Claude Opus 5.5 models.

**What AI assisted with:** Claude Code wrote most of the code, based on my instructions.
- **Database:** I chose to track personal spending, with purchases as the main table and tags as the supporting table. Claude Code wrote the schema, sample data, indexes and `app_user` role, and tested the indexes.
- **Transactions:** I worked with Claude Code on these. I chose to change the code rather than only discuss concurrency, and Claude Code proposed the isolation levels.
- **Backend:** the FastAPI endpoints and SQL queries, including the query parameters
- **Frontend:** the React pages and styling
- **Other:** planning, debugging, automated tests, the GitHub upload, and drafts of this README and my demo script

**What I decided or changed:**
- I chose the purchase tracker idea and the stack (FastAPI, PostgreSQL, React and TypeScript).
- I asked for stores and categories to be addable from the app, and for custom dropdowns.
- I chose the visual design and had layout problems fixed, such as misaligned table columns and cut-off names on the Manage page.
- I decided to run the app locally instead of deploying it to AWS.

**How I verified the output:**
- I used the app in the browser and ran SQL against the database in `psql`.
- I had Claude Code test adding, editing and deleting purchases, the report, deleting a tag in use, and an injection attempt.
- I checked my isolation answers against the PostgreSQL 17 docs. The Transaction Isolation page confirmed that READ COMMITTED takes a new snapshot for each statement, that REPEATABLE READ keeps one snapshot from its first statement, that a second UPDATE of the same row waits and then rechecks its WHERE clause, and that a REPEATABLE READ update that hits a conflict must be retried from the start. The MVCC introduction confirmed that reads and writes don't block each other, which matched my test.
- I checked the index column order against the Multicolumn Indexes page in the same docs. It confirmed that equality conditions on the leading columns, plus a range on the next column, limit how much of the index is scanned. So `(category_id, purchase_date)` reads only one category's dates, while `(purchase_date, category_id)` would read every category's purchases in the date range.
- I ran the isolation test myself in two psql windows. I predicted the counts first, then confirmed that a REPEATABLE READ transaction kept its snapshot while another session inserted a purchase, and that the insert didn't have to wait.
- I answered quiz questions from Claude Code on the indexes and isolation levels to check my understanding before choosing them.
