#!/bin/sh
set -eu
export PUBLIC_ORIGIN="${PUBLIC_ORIGIN:-${RENDER_EXTERNAL_URL:?}}"
cd /api
npx prisma migrate deploy
PORT=3001 node dist/main.js &
api=$!
cd /web
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000 &
web=$!
caddy run --config /srv/Caddyfile &
proxy=$!
trap 'kill "$api" "$web" "$proxy" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
while kill -0 "$api" && kill -0 "$web" && kill -0 "$proxy"; do
    sleep 2
done
exit 1
