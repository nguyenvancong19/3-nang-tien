FROM caddy:2-alpine AS proxy
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
FROM base AS api
WORKDIR /api
COPY apps/api/ ./
RUN npm ci && npx prisma generate && npm run build
FROM base AS web
WORKDIR /web
COPY apps/web/ ./
RUN npm ci && npm run build
FROM base
COPY --from=proxy /usr/bin/caddy /usr/bin/caddy
COPY --from=api /api /api
COPY --from=web /web /web
COPY scripts/render-start.sh scripts/Caddyfile /srv/
RUN sed -i 's/\r$//' /srv/render-start.sh /srv/Caddyfile
CMD ["sh","/srv/render-start.sh"]
