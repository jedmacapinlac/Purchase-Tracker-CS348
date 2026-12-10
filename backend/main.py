from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from psycopg import errors, sql
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from db import pool


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open()
    yield
    pool.close()


app = FastAPI(title="Purchase Tracker", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_methods=["*"],
    allow_headers=["*"],
)


class PurchaseIn(BaseModel):
    purchase_date: date
    amount: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    description: Optional[str] = None
    store_id: int
    category_id: int
    tag_ids: list[int] = []


# ---------- Lookups: these feed the dropdowns / checkbox lists (nothing hardcoded) ----------

@app.get("/categories")
def list_categories():
    with pool.connection() as conn:
        return conn.execute("SELECT id, name FROM categories ORDER BY name").fetchall()


@app.get("/stores")
def list_stores():
    with pool.connection() as conn:
        return conn.execute("SELECT id, name, location FROM stores ORDER BY name").fetchall()


# Names are trimmed and length-checked by Pydantic before they reach SQL.
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class CategoryIn(BaseModel):
    name: Name


class StoreIn(BaseModel):
    name: Name
    location: Optional[str] = None


@app.post("/categories", status_code=201)
def create_category(c: CategoryIn):
    try:
        with pool.connection() as conn:
            return conn.execute(
                "INSERT INTO categories (name) VALUES (%s) RETURNING id, name", (c.name,)
            ).fetchone()
    except errors.UniqueViolation:
        raise HTTPException(409, f"Category “{c.name}” already exists")


@app.post("/stores", status_code=201)
def create_store(s: StoreIn):
    try:
        with pool.connection() as conn:
            return conn.execute(
                "INSERT INTO stores (name, location) VALUES (%s, %s) RETURNING id, name, location",
                (s.name, s.location),
            ).fetchone()
    except errors.UniqueViolation:
        raise HTTPException(409, f"Store “{s.name}” already exists")


class NameIn(BaseModel):
    name: Name


@app.post("/tags", status_code=201)
def create_tag(t: NameIn):
    try:
        with pool.connection() as conn:
            return conn.execute("INSERT INTO tags (name) VALUES (%s) RETURNING id, name", (t.name,)).fetchone()
    except errors.UniqueViolation:
        raise HTTPException(409, f"Tag “{t.name}” already exists")


# ---------- Manage page: rename / delete lookups ----------

@app.get("/manage")
def manage_lists():
    """Lookup lists with how many purchases use each item (shown on the Manage page)."""
    with pool.connection() as conn:
        return {
            "categories": conn.execute(
                """SELECT c.id, c.name, COUNT(p.id) AS purchase_count
                   FROM categories c LEFT JOIN purchases p ON p.category_id = c.id
                   GROUP BY c.id ORDER BY c.name"""
            ).fetchall(),
            "stores": conn.execute(
                """SELECT s.id, s.name, s.location, COUNT(p.id) AS purchase_count
                   FROM stores s LEFT JOIN purchases p ON p.store_id = s.id
                   GROUP BY s.id ORDER BY s.name"""
            ).fetchall(),
            "tags": conn.execute(
                """SELECT t.id, t.name, COUNT(pt.purchase_id) AS purchase_count
                   FROM tags t LEFT JOIN purchase_tags pt ON pt.tag_id = t.id
                   GROUP BY t.id ORDER BY t.name"""
            ).fetchall(),
        }


# Table/column names can't be %s parameters, so they come from this fixed map (never from
# the request) and are quoted with sql.Identifier. Ids and names are still bound parameters.
LOOKUPS = {"categories": ("Category", "category_id"), "stores": ("Store", "store_id"), "tags": ("Tag", None)}


def _rename(table: str, item_id: int, name: str):
    label = LOOKUPS[table][0]
    try:
        with pool.connection() as conn:
            row = conn.execute(
                sql.SQL("UPDATE {} SET name = %s WHERE id = %s RETURNING *").format(sql.Identifier(table)),
                (name, item_id),
            ).fetchone()
    except errors.UniqueViolation:
        raise HTTPException(409, f"{label} “{name}” already exists")
    if row is None:
        raise HTTPException(404, f"{label} not found")
    return row


def _delete_unused(table: str, item_id: int):
    """Delete a store/category only if no purchase references it."""
    label, fk_col = LOOKUPS[table]
    try:
        with pool.connection() as conn:
            used = conn.execute(
                sql.SQL("SELECT COUNT(*) AS n FROM purchases WHERE {} = %s").format(sql.Identifier(fk_col)),
                (item_id,),
            ).fetchone()["n"]
            if used:
                raise HTTPException(
                    409, f"{label} is used by {used} purchase{'s' if used != 1 else ''}. Reassign or delete those first."
                )
            cur = conn.execute(sql.SQL("DELETE FROM {} WHERE id = %s").format(sql.Identifier(table)), (item_id,))
    except errors.ForeignKeyViolation:
        # A purchase was added between the count and the delete; the FK still protects us.
        raise HTTPException(409, f"{label} is still used by purchases.")
    if cur.rowcount == 0:
        raise HTTPException(404, f"{label} not found")


@app.put("/categories/{item_id}")
def rename_category(item_id: int, body: NameIn):
    return _rename("categories", item_id, body.name)


@app.put("/stores/{item_id}")
def rename_store(item_id: int, body: NameIn):
    return _rename("stores", item_id, body.name)


@app.put("/tags/{item_id}")
def rename_tag(item_id: int, body: NameIn):
    return _rename("tags", item_id, body.name)


@app.delete("/categories/{item_id}", status_code=204)
def delete_category(item_id: int):
    _delete_unused("categories", item_id)


@app.delete("/stores/{item_id}", status_code=204)
def delete_store(item_id: int):
    _delete_unused("stores", item_id)


@app.delete("/tags/{item_id}", status_code=204)
def delete_tag(item_id: int):
    # One statement: purchase_tags.tag_id is ON DELETE CASCADE, so the links go with the tag.
    # (Unlinking first in Python left a race: a purchase tagged with it in between made the
    # DELETE fail with a foreign key error.)
    with pool.connection() as conn:
        cur = conn.execute("DELETE FROM tags WHERE id = %s", (item_id,))
        if cur.rowcount == 0:
            raise HTTPException(404, "Tag not found")


@app.get("/tags")
def list_tags():
    with pool.connection() as conn:
        return conn.execute("SELECT id, name FROM tags ORDER BY name").fetchall()


# ---------- Requirement 1: CRUD on purchases (+ purchase_tags) ----------

PURCHASE_SELECT = """
    SELECT p.id, p.purchase_date, p.amount, p.description,
           p.store_id, s.name AS store,
           p.category_id, c.name AS category,
           COALESCE(array_agg(t.name ORDER BY t.name) FILTER (WHERE t.id IS NOT NULL), '{}') AS tags,
           COALESCE(array_agg(t.id)   FILTER (WHERE t.id IS NOT NULL), '{}') AS tag_ids
    FROM purchases p
    JOIN stores s ON s.id = p.store_id
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN purchase_tags pt ON pt.purchase_id = p.id
    LEFT JOIN tags t ON t.id = pt.tag_id
"""


@app.get("/purchases")
def list_purchases():
    with pool.connection() as conn:
        return conn.execute(
            PURCHASE_SELECT + " GROUP BY p.id, s.name, c.name ORDER BY p.purchase_date DESC, p.id DESC"
        ).fetchall()


@app.get("/purchases/{purchase_id}")
def get_purchase(purchase_id: int):
    with pool.connection() as conn:
        row = conn.execute(
            PURCHASE_SELECT + " WHERE p.id = %s GROUP BY p.id, s.name, c.name", (purchase_id,)
        ).fetchone()
    if row is None:
        raise HTTPException(404, "Purchase not found")
    return row


def _write_tags(conn, purchase_id: int, tag_ids: list[int]):
    conn.execute("DELETE FROM purchase_tags WHERE purchase_id = %s", (purchase_id,))
    if tag_ids:
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO purchase_tags (purchase_id, tag_id) VALUES (%s, %s)",
                [(purchase_id, t) for t in set(tag_ids)],
            )


@app.post("/purchases", status_code=201)
def create_purchase(p: PurchaseIn):
    try:
        # `with pool.connection()` is one transaction: purchase + tags commit together or not at all.
        with pool.connection() as conn:
            row = conn.execute(
                """INSERT INTO purchases (purchase_date, amount, description, store_id, category_id)
                   VALUES (%s, %s, %s, %s, %s) RETURNING id""",
                (p.purchase_date, p.amount, p.description, p.store_id, p.category_id),
            ).fetchone()
            _write_tags(conn, row["id"], p.tag_ids)
    except errors.ForeignKeyViolation:
        raise HTTPException(400, "Unknown store, category, or tag")
    return get_purchase(row["id"])


@app.put("/purchases/{purchase_id}")
def update_purchase(purchase_id: int, p: PurchaseIn):
    try:
        with pool.connection() as conn:
            cur = conn.execute(
                """UPDATE purchases
                   SET purchase_date = %s, amount = %s, description = %s, store_id = %s, category_id = %s
                   WHERE id = %s""",
                (p.purchase_date, p.amount, p.description, p.store_id, p.category_id, purchase_id),
            )
            if cur.rowcount == 0:
                raise HTTPException(404, "Purchase not found")
            _write_tags(conn, purchase_id, p.tag_ids)
    except errors.ForeignKeyViolation:
        raise HTTPException(400, "Unknown store, category, or tag")
    return get_purchase(purchase_id)


@app.delete("/purchases/{purchase_id}", status_code=204)
def delete_purchase(purchase_id: int):
    with pool.connection() as conn:
        cur = conn.execute("DELETE FROM purchases WHERE id = %s", (purchase_id,))
    if cur.rowcount == 0:
        raise HTTPException(404, "Purchase not found")


# ---------- Requirement 2: filtered report ----------

@app.get("/report")
def report(
    start: Optional[date] = None,
    end: Optional[date] = None,
    category_id: Optional[int] = None,
    store_id: Optional[int] = None,
    min_amount: Optional[Decimal] = None,
    max_amount: Optional[Decimal] = None,
):
    # Each optional filter is "(%s IS NULL OR col op %s)" so the SQL text is fixed
    # and every value is a bound parameter.
    where = """
        WHERE (%(start)s::date IS NULL OR p.purchase_date >= %(start)s)
          AND (%(end)s::date IS NULL OR p.purchase_date <= %(end)s)
          AND (%(category_id)s::int IS NULL OR p.category_id = %(category_id)s)
          AND (%(store_id)s::int IS NULL OR p.store_id = %(store_id)s)
          AND (%(min_amount)s::numeric IS NULL OR p.amount >= %(min_amount)s)
          AND (%(max_amount)s::numeric IS NULL OR p.amount <= %(max_amount)s)
    """
    params = dict(start=start, end=end, category_id=category_id, store_id=store_id,
                  min_amount=min_amount, max_amount=max_amount)
    base = """
        FROM purchases p
        JOIN stores s ON s.id = p.store_id
        JOIN categories c ON c.id = p.category_id
    """
    with pool.connection() as conn:
        # The report runs 3 queries. REPEATABLE READ gives all of them one snapshot, so the
        # summary always matches the rows listed even if someone commits a purchase in between.
        # READ ONLY means it never blocks writers and can't hit a serialization failure.
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        rows = conn.execute(
            "SELECT p.id, p.purchase_date, p.amount, p.description, s.name AS store, c.name AS category "
            + base + where + " ORDER BY p.purchase_date DESC, p.id DESC",
            params,
        ).fetchall()
        stats = conn.execute(
            """SELECT COUNT(*) AS count,
                      COALESCE(SUM(p.amount), 0) AS total,
                      COALESCE(ROUND(AVG(p.amount), 2), 0) AS average,
                      COALESCE(MAX(p.amount), 0) AS largest """
            + base + where,
            params,
        ).fetchone()
        by_category = conn.execute(
            "SELECT c.name AS category, COUNT(*) AS count, SUM(p.amount) AS total "
            + base + where + " GROUP BY c.name ORDER BY total DESC",
            params,
        ).fetchall()
    return {"purchases": rows, "stats": stats, "by_category": by_category}


# ---------- Production: serve the built React app from the same origin ----------
# Mounted last so every API route above wins. Only active when frontend/dist exists
# (the Docker image builds it); local dev still uses the Vite dev server.
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if not DIST.is_dir():
    DIST = Path(__file__).resolve().parent / "static"
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
