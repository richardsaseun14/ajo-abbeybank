# Built from the repo root (see docker-compose.yml): the API needs the shared package too.
FROM node:22-slim
WORKDIR /app

# Install first, from the manifests only, so code changes reuse this layer.
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci --workspace api --workspace shared

COPY shared shared
COPY api api

WORKDIR /app/api
EXPOSE 4000
# Bring the schema up to date, add demo data if the database is empty, then serve.
CMD ["sh", "-c", "npx tsx src/db/migrate.ts && npx tsx src/db/seed.ts && exec npx tsx src/server.ts"]
