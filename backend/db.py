import os

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

DATABASE_URL = os.environ.get("DATABASE_URL", "dbname=purchase_tracker")

# Every query in this app goes through this pool and uses %s placeholders,
# so user input is always sent to Postgres as parameters, never spliced into SQL.
#
# force_custom_plan: psycopg turns a query that runs 5+ times into a server-side prepared
# statement, and Postgres may then switch to a *generic* plan. The report's
# "(%s IS NULL OR col >= %s)" filters can't use the indexes in a generic plan, so we ask for
# a plan built from the actual parameter values every time.
pool = ConnectionPool(
    DATABASE_URL,
    min_size=1,
    max_size=5,
    kwargs={"row_factory": dict_row, "options": "-c plan_cache_mode=force_custom_plan"},
    open=False,
)
