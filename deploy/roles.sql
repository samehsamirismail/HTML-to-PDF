-- Creates the two database accounts (SEC-14). Run once as the database owner:
--   psql -v ON_ERROR_STOP=1 -v app_password=... -v migrator_password=... -f roles.sql
-- app_migrator owns the tables. app_user can only read and write rows.
CREATE ROLE app_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE app_user LOGIN PASSWORD :'app_password';
SELECT current_database() AS db \gset
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE :"db" TO app_migrator;
GRANT CONNECT ON DATABASE :"db" TO app_user;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO app_migrator;
GRANT USAGE ON SCHEMA public TO app_user;
