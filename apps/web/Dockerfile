# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/converter/package.json apps/converter/
COPY apps/egress/package.json apps/egress/
COPY packages/shared/package.json packages/shared/

FROM manifests AS build
RUN npm ci --ignore-scripts --no-audit --no-fund -w @app/web -w @app/shared --include-workspace-root
COPY tsconfig*.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Migrations and the operator's commands. Not part of the running web app.
FROM manifests AS tools
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund -w @app/web -w @app/shared
COPY packages/shared packages/shared
COPY apps/web apps/web
USER node

FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
COPY --from=build /app/apps/web/public apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
