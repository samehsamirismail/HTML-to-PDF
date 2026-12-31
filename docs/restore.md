# Restore the database

Files are not backed up. After a restore, entries in My files whose file is gone can be converted again.

## From the host's daily snapshot

1. Stop the app: `docker compose stop web` on the app machine.
2. Restore the snapshot into a new database. Keep the old one until you are sure.
3. Point `DATABASE_URL` and `MIGRATION_DATABASE_URL` in `.env` at the new database.
4. Run `docker compose run --rm tools node apps/web/cli/migrate.ts`, then `docker compose up -d`.
5. Sign in, open My files and convert one page.
6. Accounts deleted after the snapshot was taken are back. The app keeps no list of them, so restore the newest snapshot you can. If people deleted accounts in between, tell all users that they may need to do it again.

## From a dump

Take a dump with `pg_dump -Fc`. To restore it on an empty PostgreSQL 18 server with a database named `app`:

```sh
psql "$OWNER_URL" -v ON_ERROR_STOP=1 -v app_password=... -v migrator_password=... -f deploy/roles.sql
pg_restore -d "$OWNER_URL" --exit-on-error --clean --if-exists app.dump
```

Then check two things:

```sh
psql "$APP_USER_URL" -c 'select count(*) from "user"'   # works
psql "$APP_USER_URL" -c 'create table x (a int)'        # must fail with "permission denied"
```

A dump holds personal data. Encrypt it, and delete it after use.

## Trials

| Date | What | Result |
|---|---|---|
| 2026-12-31 | Dump of the local test database, restored on a second empty server | 31 users and 17 conversions in both. `app_user` could read rows and could not create a table. |
| | Snapshot on the real host | Not done. Needed before launch (NFR-12). |
