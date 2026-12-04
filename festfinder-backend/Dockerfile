# The FeestFinder API as a container (Cloudflare Containers: cloudflare/wrangler.jsonc).
# Built from the repository's root, since the API also serves festfinder-frontend/ui at /ui:
#   docker build -f festfinder-backend/Dockerfile .
FROM node:24-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    JOBS_ENABLED=false

WORKDIR /app/festfinder-backend
COPY festfinder-backend/package.json festfinder-backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Node 24 runs the TypeScript directly: no build step.
COPY festfinder-backend/src ./src
COPY festfinder-frontend/ui /app/festfinder-frontend/ui

USER node
EXPOSE 8080
CMD ["node", "src/server.ts"]
