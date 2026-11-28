#!/usr/bin/env bash
# Recrea la base local de pruebas y aplica todas las migraciones, cada una en su transacción.
set -e
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
cd "$(dirname "$0")/../.."
$P -c "drop database if exists qk" -c "create database qk" >/dev/null
$P -d qk -f tests/local/00-supabase-shim.sql
for f in migrations/*.sql; do
  $P -d qk --single-transaction -f "$f" 2>&1 | grep -v -E "^(NOTICE|psql:.*NOTICE)" || true
  [ "${PIPESTATUS[0]}" = "0" ] || { echo "FALLÓ: $f"; exit 1; }
done
echo "Migraciones aplicadas"
