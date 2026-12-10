# syntax=docker/dockerfile:1

# ─────────────────────────────────────────────
# Stage 0: install the package manager used during builds
# ─────────────────────────────────────────────
# Keep in sync with apps/chat-api/Dockerfile and apps/mcp-app-sandbox/Dockerfile when bumping the base image or npm.
FROM node:24.24.0-alpine3.24 AS node-base

# Pin npm for builds; remove its bundled dependencies from the final image below.
RUN apk upgrade --no-cache libcrypto3 libssl3 zlib busybox busybox-binsh ssl_client \
    && npm install --global npm@12.1.0

# ─────────────────────────────────────────────
# Stage 1: install all workspace dependencies
# ─────────────────────────────────────────────
FROM node-base AS deps

WORKDIR /workspace

# Copy every workspace package.json (--parents preserves directory structure)
# so npm workspaces can create the correct symlinks before any source arrives.
COPY --parents package.json package-lock.json apps/*/package.json libs/*/package.json ./

RUN npm ci --ignore-scripts

# ─────────────────────────────────────────────
# Stage 2: build both apps
# ─────────────────────────────────────────────
FROM deps AS builder

# Copy the full monorepo source on top of the installed node_modules
COPY . .

# Build the React SPA → apps/chat/dist/ and overlay sandbox → apps/chat-overlay-sandbox/dist/
# Keep Docker builds deterministic: parallel Nx build/typecheck tasks can race
# while reading and regenerating declaration outputs in a clean image layer.
RUN npm exec -- nx run-many --target=build --projects=@epam/chat,chat-overlay-sandbox --parallel=1

# Build NestJS, generate a pruned package.json/lockfile, and copy
# workspace packages → apps/chat-api/dist/{main.js,package.json,...,workspace_modules/}
RUN npm exec nx run chat-api:prune

# ─────────────────────────────────────────────
# Stage 3: lean production image
# ─────────────────────────────────────────────
FROM node-base AS runner

ENV NODE_ENV=production

WORKDIR /app

# NestJS compiled bundle + pruned manifests + workspace packages
COPY --from=builder /workspace/apps/chat-api/dist ./apps/chat-api/dist

# Install only production dependencies using the pruned lockfile
# (workspace_modules are referenced via file: entries in the pruned package.json)
WORKDIR /app/apps/chat-api/dist
# Runtime starts with node directly. Project overrides do not patch global npm's
# bundled dependencies, so remove npm/npx and its cache after the last install.
RUN npm ci --omit=dev \
    && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx

# React SPA static files
# static-assets.ts resolves __dirname(dist)/../../chat/dist → /app/apps/chat/dist
COPY --from=builder /workspace/apps/chat/dist /app/apps/chat/dist

# Overlay sandbox static files served by chat-api at /overlay-sandbox when enabled.
COPY --from=builder /workspace/apps/chat-overlay-sandbox/dist /app/apps/chat-overlay-sandbox/dist

WORKDIR /app

EXPOSE 5000

CMD ["node", "apps/chat-api/dist/main.js"]
