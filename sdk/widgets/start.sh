#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -x node_modules/.bin/electron ]; then
  npm ci --no-audit --no-fund
fi
exec npm start
