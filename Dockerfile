# syntax=docker/dockerfile:1.7
#
# SuperShelf production image: one container serves the API, the dashboard (client/dist)
# and the embed SDK. The image holds no secrets and no environment-specific settings, so
# the same image is promoted from staging to production; everything comes from env vars.
#
#   docker build -t supershelf .
#   docker run --env-file server/.env -p 4000:4000 supershelf

ARG NODE_VERSION=22

# ---- 1. Build the client ---------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS client-build
WORKDIR /build/client
COPY client/package.json client/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY client/ ./
# Optional: upload source maps to Sentry. The token is a BuildKit secret, so it never ends up in
# the image:  docker build --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN ...
ARG GIT_SHA=unknown
ARG SENTRY_ORG=
ARG SENTRY_CLIENT_PROJECT=
RUN --mount=type=secret,id=sentry_auth_token,required=false \
    if [ -s /run/secrets/sentry_auth_token ]; then export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)"; fi; \
    RELEASE="$GIT_SHA" SENTRY_ORG="$SENTRY_ORG" SENTRY_CLIENT_PROJECT="$SENTRY_CLIENT_PROJECT" npm run build

# ---- 2. Install server production dependencies -----------------------------------------
FROM node:${NODE_VERSION}-alpine AS server-deps
WORKDIR /build/server
COPY server/package.json server/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

# ---- 3. Runtime ------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runtime

# tini forwards SIGTERM to Node so graceful shutdown runs on deploys.
# postgresql17-client provides pg_dump / pg_restore for the backup jobs (scripts/backup.js).
RUN apk add --no-cache tini postgresql17-client

ENV NODE_ENV=production \
    PORT=4000 \
    SUPERSHELF_DATA_DIR=/app/data \
    NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

COPY --from=server-deps --chown=node:node /build/server/node_modules ./server/node_modules
COPY --chown=node:node server/ ./server/
COPY --chown=node:node sdk/ ./sdk/
# Terms, Privacy Policy and DPA served at /legal
COPY --chown=node:node legal/ ./legal/
COPY --from=client-build --chown=node:node /build/client/dist ./client/dist

# Only used for local storage / PGlite outside production; production uses Postgres and S3/R2.
RUN mkdir -p /app/data && chown node:node /app/data

# Recorded in the image so a running container can say which release it is.
ARG GIT_SHA=unknown
ENV RELEASE=${GIT_SHA}

USER node
WORKDIR /app/server
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--import", "./instrument.js", "index.js"]
