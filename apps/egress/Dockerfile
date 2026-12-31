# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/egress/package.json apps/egress/
COPY packages/shared/package.json packages/shared/
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund -w @app/egress -w @app/shared
COPY packages/shared packages/shared
COPY apps/egress apps/egress
ENV NODE_ENV=production
USER node
CMD ["node", "apps/egress/src/main.ts"]
