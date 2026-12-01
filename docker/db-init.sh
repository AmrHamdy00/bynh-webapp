#!/bin/sh
# Runs once, when the database volume is first created: the app's own role (not a superuser) owning its database.
set -eu
psql -v ON_ERROR_STOP=1 --username postgres <<SQL
CREATE ROLE bynh LOGIN PASSWORD '${APP_DB_PASSWORD}';
CREATE DATABASE bynh OWNER bynh;
REVOKE ALL ON DATABASE bynh FROM PUBLIC;
SQL
