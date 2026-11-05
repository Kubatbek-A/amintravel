# syntax=docker/dockerfile:1.10
# One image for every role: web (default command), worker, migrate and create-admin.

# --- build: the whole workspace with dev dependencies -------------------------------------------
FROM node:24.21.0-bookworm-slim AS build
WORKDIR /src
# pnpm in the exact version of package.json `packageManager`, without corepack downloading it later.
RUN npm install --global --no-fund --no-audit pnpm@10.34.3
# Dependencies first: this layer is reused as long as the lockfile does not change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @amin/contracts --filter @amin/api --filter @amin/admin build
# The API with production dependencies only, @amin/contracts copied in as a real package.
RUN pnpm deploy --filter @amin/api --prod --legacy /out \
 && rm -f /out/dist/tsconfig.build.tsbuildinfo

# --- runtime: what the server runs --------------------------------------------------------------
FROM node:24.21.0-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    ADMIN_DIST_DIR=/app/admin \
    # A sign-in hashes a password on the libuv thread pool (~250 ms, 64 MiB each): 8 threads let
    # 8 run at once instead of 4. Memory: 8 × 64 MiB at worst.
    UV_THREADPOOL_SIZE=8
WORKDIR /app/api
# Owned by root: the process (user node) can read the code but not change it.
COPY --from=build /out ./
COPY --from=build /src/apps/admin/dist /app/admin
# The files of messages (MEDIA_DIR): a volume is mounted here; owned by node, so a new volume is too.
RUN mkdir -p /var/lib/amin/media && chown node:node /var/lib/amin/media
USER node
EXPOSE 3000
# web; the other roles override the command: node dist/worker.js | dist/migrate.js | dist/create-admin.js | dist/supplier-probe.js | dist/alert-probe.js
# | dist/instagram-probe.js
CMD ["node", "dist/main.js"]
