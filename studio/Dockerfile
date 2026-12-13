FROM node:24-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
RUN mkdir -p /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
# Bind-mounted ./data is usually root-owned: fix it, then drop to the unprivileged user.
ENTRYPOINT ["sh", "-c", "chown -R node:node /data && exec su-exec node \"$@\"", "--"]
CMD ["node", "src/server.js"]
