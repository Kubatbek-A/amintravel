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

echo "migrate: $(pnpm --filter @amin/api migrate 2>&1 | grep -o '"applied":[0-9]*')"
EMAIL="smoke-$(date +%s)@example.com"
CREATED=$(pnpm --filter @amin/api create-admin --email "$EMAIL" --name "Smoke Admin" 2>&1)
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
PORT=3100 "$NODE" apps/api/dist/main.js > smoke-web.log 2>&1 &
WEB=$!
wait_for "curl -sf -o /dev/null http://127.0.0.1:3100/api/health"
echo "admin served: $(grep -c '"msg":"admin panel served from' smoke-web.log)"
echo "page: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/managers)"
echo "api 404: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/api/nope)"
E2E_BASE_URL=http://127.0.0.1:3100 E2E_EMAIL="$EMAIL" E2E_PASSWORD="$PASSWORD" pnpm e2e > smoke-e2e.log 2>&1
E2E=$?
echo "e2e exit: $E2E $(grep -oE '[0-9]+ passed' smoke-e2e.log)"
kill -TERM $WEB; wait $WEB; WEB_EXIT=$?
echo "web exit: $WEB_EXIT"
echo "error lines: $(grep -c '"level":50' smoke-web.log)"
[ $E2E -ne 0 ] && cat smoke-e2e.log
rm -f smoke-web.log smoke-e2e.log
[ $E2E -eq 0 ] && [ $WEB_EXIT -eq 0 ]
