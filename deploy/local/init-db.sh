#!/bin/sh
# Runs once, when the local database is created.
set -eu
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v app_password="$APP_USER_PASSWORD" -v migrator_password="$APP_MIGRATOR_PASSWORD" -f /roles.sql
