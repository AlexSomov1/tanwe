FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
RUN npm ci

COPY apps/backend apps/backend
COPY apps/frontend apps/frontend
RUN npm run db:generate && npm run build && npm cache clean --force

ENV NODE_ENV=production
EXPOSE 3001

CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy --schema apps/backend/prisma/schema.prisma && exec node apps/backend/dist/index.js"]
