#!/usr/bin/env bash
# The built server in a real browser: a fresh database, migrations, a first administrator, the
# built web process on port 3100, then `pnpm e2e` (Playwright in Google Chrome). Prints one line
# per check; CI runs it after `pnpm check`, a developer runs it from the repository root.
#
#   TEST_DATABASE_ADMIN_URL  maintenance database of the PostgreSQL server
#                            (default: the development server of `pnpm db:up`)
set -uo pipefail
ADMIN_URL=${TEST_DATABASE_ADMIN_URL:-postgres://amin:amin@127.0.0.1:55432/postgres}
NODE=$PWD/node_modules/node/bin/node
[ -x "$NODE" ] || NODE=node

# Waits up to 20 s for a condition, then reports and moves on instead of hanging.
wait_for() { for _ in $(seq 1 100); do eval "$1" && return 0; sleep 0.2; done; echo "timed out: $1"; return 1; }

# A database of its own, named like the test databases: the stale-database cleanup removes it.
# Checked first: an error about a malformed URL would print the URL, password included.
"$NODE" -e "process.exit(URL.canParse(process.argv[1]) ? 0 : 1)" "$ADMIN_URL" ||
  { echo "TEST_DATABASE_ADMIN_URL is not a valid URL" >&2; exit 1; }
SMOKE_DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
(cd apps/api && "$NODE" --input-type=module -e "
  import pg from 'pg';
  const client = new pg.Client({ connectionString: process.argv[1] });
  await client.connect();
  await client.query('CREATE DATABASE \"' + process.argv[2] + '\"');
  await client.end();
" "$ADMIN_URL" "$SMOKE_DB")
DATABASE_URL=$(cd apps/api && "$NODE" -e "const u = new URL(process.argv[1]); u.pathname = '/' + process.argv[2]; console.log(u.href)" "$ADMIN_URL" "$SMOKE_DB")
export DATABASE_URL

MIGRATE=$(pnpm --filter @amin/api migrate 2>&1 | grep -o '"applied":[0-9]*')
echo "migrate: $MIGRATE"
USERNAME="smoke-$(date +%s)"
CREATED=$(pnpm --filter @amin/api create-admin --username "$USERNAME" --name "Smoke Admin" 2>&1)
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
# Without a password both browser scenarios skip and Playwright still exits 0.
[ -n "$PASSWORD" ] || { echo "smoke: FAILED (no administrator password)" >&2; exit 1; }
PORT=3100 "$NODE" apps/api/dist/main.js > smoke-web.log 2>&1 &
WEB=$!
wait_for "curl -sf -o /dev/null http://127.0.0.1:3100/api/health"
SERVED=$(grep -c '"msg":"admin panel served from' smoke-web.log)
echo "admin served: $SERVED"
PAGE=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/managers)
echo "page: $PAGE"
API404=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/api/nope)
echo "api 404: $API404"
E2E_BASE_URL=http://127.0.0.1:3100 E2E_USERNAME="$USERNAME" E2E_PASSWORD="$PASSWORD" pnpm e2e > smoke-e2e.log 2>&1
E2E=$?
PASSED=$(grep -oE '[0-9]+ passed' smoke-e2e.log)
echo "e2e exit: $E2E $PASSED"
kill -TERM $WEB; wait $WEB; WEB_EXIT=$?
echo "web exit: $WEB_EXIT"
ERRORS=$(grep -c '"level":50' smoke-web.log)
echo "error lines: $ERRORS"

# Every printed value against its expected one; a mismatch fails the run.
FAILED=0
expect() { [ "$2" = "$3" ] || { echo "smoke: FAILED ($1)" >&2; FAILED=1; }; }
# Every migration of the repository is applied to the empty database.
MIGRATIONS=$(find apps/api/drizzle -maxdepth 1 -name '*.sql' | wc -l | tr -d ' ')
expect migrate "$MIGRATE" "\"applied\":$MIGRATIONS"
expect "admin served" "$SERVED" 1
expect page "$PAGE" '200 text/html; charset=utf-8'
expect "api 404" "$API404" '404 application/json; charset=utf-8'
expect "e2e exit" "$E2E $PASSED" '0 4 passed'
expect "web exit" "$WEB_EXIT" 0
expect "error lines" "$ERRORS" 0
if [ $FAILED -ne 0 ]; then
  echo "--- last 50 lines of the web log ---" >&2
  tail -n 50 smoke-web.log >&2
  echo "--- e2e log ---" >&2
  cat smoke-e2e.log >&2
fi
rm -f smoke-web.log smoke-e2e.log
[ $FAILED -eq 0 ]
