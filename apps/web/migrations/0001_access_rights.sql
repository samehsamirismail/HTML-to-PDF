-- app_user reads and writes rows and nothing more (architecture 8.1).
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;--> statement-breakpoint
-- The app cannot change its own history (ADM-05).
REVOKE UPDATE, DELETE ON activity_log FROM app_user;--> statement-breakpoint
CREATE FUNCTION purge_activity_log() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS $$ DELETE FROM activity_log WHERE created_at < now() - interval '12 months' $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION purge_activity_log() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION purge_activity_log() TO app_user;
