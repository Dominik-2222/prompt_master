#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -f .env.local ]; then
  set -a
  . ./.env.local
  set +a
fi
if [ -x .venv/bin/python ]; then
  exec .venv/bin/python local/server.py
fi
exec python3 local/server.py
