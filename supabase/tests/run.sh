#!/bin/sh
# Runs the database rules against a throwaway local Postgres. Nothing touches the real project.
set -e
here=$(cd "$(dirname "$0")" && pwd); tmp=$(mktemp -d); bin=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
"$bin/initdb" -D "$tmp/d" -U postgres -A trust >/dev/null
"$bin/pg_ctl" -D "$tmp/d" -o "-k $tmp -c listen_addresses=''" -l "$tmp/log" -w start >/dev/null
trap '"$bin/pg_ctl" -D "$tmp/d" -m immediate stop >/dev/null; rm -rf "$tmp"' EXIT
p="psql -h $tmp -U postgres -q -t -v ON_ERROR_STOP=1"
$p -f "$here/stubs.sql"; for f in "$here"/../migrations/*.sql; do $p -f "$f"; done
$p -f "$here/core_test.sql"; $p -f "$here/links_test.sql"
$p -f "$here/tv_test.sql"
$p -f "$here/player_test.sql"
$p -f "$here/orb_test.sql"
