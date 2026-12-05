#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -f .env.local ]; then
  set -a
  . ./.env.local
  set +a
fi
exec python3 local/server.py
