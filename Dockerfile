# syntax=docker/dockerfile:1

# ---- Build stage ----
FROM node:22-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Runtime stage ----
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/drizzle.config.ts ./drizzle.config.ts
# agents-library is read from disk at runtime (server/_core/agents-library.ts),
# not bundled by esbuild — must ship the markdown files explicitly.
COPY --from=build /app/server/agents-library ./server/agents-library

EXPOSE 3000
CMD ["node", "dist/index.js"]
