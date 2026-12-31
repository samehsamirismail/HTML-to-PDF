#!/bin/sh
# One container does one job and exits. Docker then restarts it with an empty disk (SEC-19).
# claim.ts is the only process that holds the converter token. "env -i" drops the
# token before any page is opened, so a page that takes over the browser cannot
# ask for other jobs.
set -eu
umask 077
node src/claim.ts
exec env -i PATH="$PATH" HOME=/tmp LANG=C.UTF-8 \
  API_URL="$API_URL" PROXY_URL="$PROXY_URL" \
  PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-}" PDFBOX_JAR="${PDFBOX_JAR:-}" \
  node src/run.ts
