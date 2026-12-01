#!/usr/bin/env bash
# The database side of supporters, tested in a scratch Postgres (never the real project):
#   1. loads a stand-in for Supabase's auth (tests/supabase-stub.sql) and the app's SQL (supabase/*.sql)
#   2. runs tests/supporters.sql — who may see and do what
#   3. with --browser: runs the supporter walkthrough (tests/support.cjs) with the app talking to
#      these real functions instead of the JavaScript stand-in (needs `npm run build` and Playwright)
# Which Postgres: the usual PGHOST / PGPORT / PGUSER / PGPASSWORD. It must be one you can throw
# away — the script (re)creates the database "hl_test" and makes the roles anon / authenticated / service_role.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=hl_test
P=(psql -X -q -v ON_ERROR_STOP=1)

"${P[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB" 2>&1 | grep -v NOTICE || true
"${P[@]}" -d "$DB" -f tests/supabase-stub.sql
for f in shared_calendars account_data supporters; do "${P[@]}" -d "$DB" -f "supabase/$f.sql" 2>&1 | grep -v NOTICE || true; done
# The migration must be safe to run twice.
"${P[@]}" -d "$DB" -f supabase/supporters.sql 2>&1 | grep -v NOTICE || true
"${P[@]}" -d "$DB" -f tests/supporters.sql

if [ "${1:-}" = "--browser" ]; then
  PORT=8772
  node tools/serve.mjs "$PORT" >/dev/null 2>&1 &
  SERVER=$!
  trap 'kill $SERVER 2>/dev/null || true' EXIT
  sleep 1
  HL_PG="-d $DB" node tests/support.cjs "http://localhost:$PORT/"
fi
