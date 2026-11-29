FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV DATA_DIR=/data PORT=3000
RUN mkdir -p /data /reader-auth && chown node:node /data /reader-auth
USER node
EXPOSE 3000 14551
CMD ["node","--experimental-strip-types","src/server.ts"]
