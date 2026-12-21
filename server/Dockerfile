# PulseCheck API: small production image (Node 20 on Alpine, runtime dependencies only).
FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first so this layer is cached until package*.json changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

# Never run as root inside the container.
USER node
EXPOSE 4000

# Docker marks the container unhealthy if the API cannot reach MongoDB.
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://localhost:4000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
