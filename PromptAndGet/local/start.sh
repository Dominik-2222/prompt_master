#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
postgres_override_set=${PROMPTANDGET_POSTGRES_URL+x}
postgres_override=${PROMPTANDGET_POSTGRES_URL-}
if [ -f .env.local ]; then
  set -a
  . ./.env.local
  set +a
fi
if [ "$postgres_override_set" = x ]; then
  export PROMPTANDGET_POSTGRES_URL="$postgres_override"
fi
if [ -x .venv/bin/python ]; then
  exec .venv/bin/python local/server.py
fi
exec python3 local/server.py
