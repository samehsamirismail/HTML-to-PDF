# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS node
FROM eclipse-temurin:25-jre-noble AS java

# The Playwright version here and in package.json must be the same, because the image carries the browser.
FROM mcr.microsoft.com/playwright:v1.66.1-noble
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
COPY --from=java /opt/java/openjdk /opt/java
ENV PATH=/opt/java/bin:/usr/local/bin:/usr/bin:/bin NODE_ENV=production PDFBOX_JAR=/opt/pdfbox/pdfbox-app.jar
ADD --chmod=644 --checksum=sha256:f6b3a80c39747ff0ef5d06708bc03882152403de58dbef4a1fbffbee568eceb1 \
  https://repo1.maven.org/maven2/org/apache/pdfbox/pdfbox-app/3.0.8/pdfbox-app-3.0.8.jar /opt/pdfbox/pdfbox-app.jar
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/converter/package.json apps/converter/
COPY packages/shared/package.json packages/shared/
RUN node /usr/local/lib/node_modules/npm/bin/npm-cli.js ci --ignore-scripts --omit=dev --no-audit --no-fund -w @app/converter -w @app/shared
COPY packages/shared packages/shared
COPY apps/converter apps/converter
WORKDIR /app/apps/converter
USER pwuser
ENTRYPOINT ["sh", "entrypoint.sh"]
