-- Least-privilege role the app can connect as (DATABASE_URL="dbname=purchase_tracker user=app_user"). Run once as the DB owner/admin, after schema.sql.
-- Even if an injection bug existed, this role cannot DROP/ALTER/CREATE anything.
-- Set the password with:  psql ... -v app_password="'...'" -f roles.sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN;
  END IF;
END $$;
ALTER ROLE app_user PASSWORD :app_password;

GRANT SELECT, INSERT, UPDATE, DELETE ON categories, stores, tags, purchases, purchase_tags TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
