FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY src/web.ts src/web.ts
COPY public public
COPY ["docs/dudian-logo.png","docs/Street Talk reading week dashboard-2.png","docs/"]
USER node
CMD ["node","--experimental-strip-types","src/web.ts"]

FROM node:22-bookworm-slim AS backend
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV DATA_DIR=/data PORT=3000
RUN mkdir -p /data /reader-auth /admin-auth /service-auth && chown node:node /data /reader-auth /admin-auth /service-auth
USER node
EXPOSE 3000 14551
CMD ["node","--experimental-strip-types","src/backend.ts"]
