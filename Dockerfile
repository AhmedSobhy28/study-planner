# Multi-stage build: compile with dev dependencies, then run the compiled app
# with production dependencies only. The image applies migrations on boot so a
# fresh volume comes up ready instead of half-migrated.

# Debian slim rather than Alpine: Prisma's engine needs OpenSSL, which the
# Alpine image does not ship, and the engine fails to load without it.
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json tsconfig.build.json nest-cli.json ./
COPY prisma ./prisma
COPY src ./src
COPY public ./public
RUN npx prisma generate && npm run build && npm prune --omit=dev
# prisma stays in dependencies so the runtime image can run `migrate deploy`
# without downloading anything at container start.

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/public ./public
COPY package.json ./
EXPOSE 3000
# migrate deploy is idempotent: it applies what is missing and does nothing else.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
