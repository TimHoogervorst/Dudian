FROM node:22-bookworm-slim AS monitoring-assets
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY public public
COPY admin admin
COPY src/monitoring src/monitoring
COPY scripts/build-monitoring.mjs scripts/build-monitoring.mjs
RUN node scripts/build-monitoring.mjs && npm prune --omit=dev

FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY --from=monitoring-assets /app/node_modules node_modules
COPY src/monitoring src/monitoring
COPY src/web.ts src/web.ts
COPY src/release-history.ts src/release-history.ts
COPY releases releases
COPY public public
COPY ["docs/dudian-logo.png","docs/Street Talk reading week dashboard-2.png","docs/"]
USER node
CMD ["node","--experimental-strip-types","src/web.ts"]

FROM node:22-bookworm-slim AS app
WORKDIR /app
COPY package*.json ./
COPY --from=monitoring-assets /app/node_modules node_modules
COPY . .
ENV DATA_DIR=/data PORT=3000
RUN mkdir -p /data /reader-auth /admin-auth /service-auth && chown node:node /data /reader-auth /admin-auth /service-auth
USER node
EXPOSE 3000 14551
CMD ["node","--experimental-strip-types","src/backend.ts"]

FROM postgres:16-bookworm AS pgtools

FROM node:22-bookworm-slim AS admin
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=pgtools /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc /etc/apt/keyrings/postgresql.asc
RUN echo 'deb [signed-by=/etc/apt/keyrings/postgresql.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main' > /etc/apt/sources.list.d/postgresql.list \
    && apt-get update && apt-get install -y --no-install-recommends postgresql-client-16 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=app /app ./
RUN install -d -o node -g node -m 0700 /data /backups
ENV DATA_DIR=/data
USER node
CMD ["node","--experimental-strip-types","src/admin/server.ts"]

FROM app AS backend
