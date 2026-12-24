#!/bin/bash
# Runs once, automatically, the first time the postgres container initializes
# its data directory. Creates a second, separate database so the test suite
# never touches the dev database's seeded data.
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    CREATE DATABASE registration_platform_test;
EOSQL
