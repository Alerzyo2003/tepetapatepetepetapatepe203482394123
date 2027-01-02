#!/usr/bin/env bash
# Prueba las migraciones del SaaS en un Postgres LOCAL y desechable. Nunca se conecta a Supabase:
# levanta su propio servidor en una carpeta temporal, sin red, y lo borra al terminar.
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"; BIN="${BIN:-$(dirname "$(command -v initdb)")}"
DIR="$(mktemp -d)"; M=supabase/migrations
COMO=(); if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; COMO=(runuser -u postgres --); fi
terminar() { "${COMO[@]}" "$BIN/pg_ctl" -D "$DIR/d" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap terminar EXIT
"${COMO[@]}" "$BIN/initdb" -D "$DIR/d" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${COMO[@]}" "$BIN/pg_ctl" -D "$DIR/d" -o "-c listen_addresses='' -k $DIR -c fsync=off" -l "$DIR/log" -w start >/dev/null
sql() { env -u PGHOST -u PGPASSWORD -u DATABASE_URL psql -X -q -v ON_ERROR_STOP=1 -h "$DIR" -U postgres -d postgres "$@"; }
como_dueno() { { echo "set role dueno; set client_min_messages = warning;"; cat "$@"; } | sql -o /dev/null -f -; }
rollback() { { echo "set role dueno; set client_min_messages = warning;"; sed -n '/^-- === ROLLBACK ===/,$p' "$1" | grep -E '^-- ' | sed -e 's/^-- //' | sed -n '/^begin;/,/^commit;/p'; } | sql -o /dev/null -f -; }
huella() { sql -At -c "select md5(string_agg(x, '|' order by x)) from (
  select 'c' || table_name || column_name || is_nullable as x from information_schema.columns where table_schema = 'public'
  union all select 'p' || tablename || policyname from pg_policies where schemaname in ('public', 'storage')
  union all select 't' || tgrelid::regclass || tgname || tgenabled::text from pg_trigger where not tgisinternal
  union all select 'r' || relname || relrowsecurity || coalesce(array_to_string(reloptions, ','), '') from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')
  union all select 'i' || indexdef from pg_indexes where schemaname = 'public' and indexname not like 'pagos_dentalink_pkey'
  union all select 'f' || oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace
  union all select 'd' || id || nombre from public.pacientes) z"; }

sql -o /dev/null -f tests/sql/00_base_simulada.sql
como_dueno $M/20261229180000_pagos_dentalink.sql
como_dueno <(grep -v "crear_nada" $M/20261230100000_rx_hallazgos.sql)
ANTES="$(huella)"
echo "== migraciones (dos veces: deben poder repetirse)"
for vuelta in 1 2; do for f in $M/0[1-4]_*.sql; do como_dueno "$f"; done; done
echo "== rollback completo y vuelta a aplicar"
for f in $(ls -r $M/0[1-4]_*.sql); do rollback "$f"; done
[ "$ANTES" = "$(huella)" ] || { echo "FALLA: el rollback no dejó la base como estaba"; exit 1; }
echo "ok  el rollback deja el esquema y los datos como estaban"
for f in $M/0[1-4]_*.sql; do como_dueno "$f"; done
echo "== comportamiento"
sql -At -f tests/sql/10_aislamiento.sql 2>&1 | grep -E 'ok  |ERROR|FALLA|CONTEXT|Index|Seq|Filter|InitPlan' | sed 's/^psql:.*NOTICE: *//'
[ "${PIPESTATUS[0]}" = 0 ] && echo "TODO BIEN"
