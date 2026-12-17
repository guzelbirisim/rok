# syntax=docker/dockerfile:1

# node:26-bookworm-slim, pinned to the multi-arch index digest so rebuilds are reproducible.
# Refresh: docker buildx imagetools inspect node:26-bookworm-slim
ARG NODE_IMAGE=node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c

FROM ${NODE_IMAGE} AS base
WORKDIR /app
# Copied before the sources so dependency layers stay cached while code changes.
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/rules/package.json packages/rules/
COPY packages/shared/package.json packages/shared/

# Builds the website into apps/web/dist.
FROM base AS build
# Native modules ship prebuilt binaries; install scripts aren't needed (same as CI).
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY . .
# Public Discord application id, inlined into the web bundle by Vite. Not a secret.
ARG VITE_DISCORD_CLIENT_ID
ENV VITE_DISCORD_CLIENT_ID=${VITE_DISCORD_CLIENT_ID}
# Optional invite to the community Discord server, shown in Settings > About when set.
ARG VITE_COMMUNITY_INVITE
ENV VITE_COMMUNITY_INVITE=${VITE_COMMUNITY_INVITE}
# The version telemetry reports (the build's git sha); images are built without .git.
ARG ROK_VERSION=dev
ENV ROK_VERSION=${ROK_VERSION}
RUN npm run build

# Production dependencies of the server only (tsx included: it runs the TypeScript sources).
FROM base AS deps
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund --workspace @rok/server \
    # The server runs only the lite single-threaded Stockfish; the other builds are ~200 MB.
    && find node_modules/stockfish/bin -type f ! -name 'stockfish-*-lite-single.*' -delete \
    # TypeScript arrives as a peer of @trpc/server but nothing loads it at runtime.
    && rm -rf node_modules/typescript node_modules/@typescript \
    # @sentry/node depends on its bundler plugins (Sentry CLI, oxc parser: ~25 MB) for source-map
    # upload at build time; the SDK's runtime entry never loads them. Its own source maps (~18 MB) only
    # map the SDK's internals.
    && rm -rf node_modules/@sentry/bundler-plugins node_modules/sentry node_modules/oxc-parser node_modules/@oxc-parser node_modules/dotenv \
    && find node_modules/@sentry -name '*.map' -delete

FROM ${NODE_IMAGE} AS runtime
# tini as PID 1 forwards SIGTERM to node and reaps zombies.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    DATA_DIR=/data
# Everything under /app stays root-owned and read-only for the app user; only /data is writable.
COPY --from=deps /app/node_modules node_modules
# npm can install production dependencies inside a workspace instead of hoisting them to the root.
# The deps stage has only manifests and installed packages, even when a workspace has no node_modules.
COPY --from=deps /app/apps/server apps/server
COPY --from=deps /app/packages packages
COPY package.json tsconfig.base.json ./
COPY packages packages
COPY apps/server apps/server
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3001
# The server reports it to clients (an open page reloads when it changes) and to error reports.
# Last, so a new version doesn't rebuild the layers above.
ARG ROK_VERSION=dev
ENV ROK_VERSION=${ROK_VERSION}
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--import", "tsx", "apps/server/src/main.ts"]
