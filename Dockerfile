# syntax=docker/dockerfile:1

# ---- build: bundle the server into one file (typecheck and tests run in CI) ----
# Runs on the machine that builds, whatever the image is for: the bundle is the same everywhere, and npm crashes under
# the emulator that would otherwise be used for ARM.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY LICENSE ./
COPY scripts/build.mjs scripts/licenses.mjs ./scripts/
COPY src ./src
RUN node scripts/build.mjs

# ---- runtime: Node plus one bundled file, no node_modules ----------------------
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8787 \
    DATABASE_PATH=/data/einvoice.db
WORKDIR /app
COPY --from=build /src/dist/server.mjs /src/dist/server.mjs.map /src/dist/licenses.txt ./
# Fonts (Inter, OFL) and the sRGB profile (CC0) for Factur-X PDFs.
COPY assets ./assets
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# node:sqlite works but still prints an ExperimentalWarning on Node 22.
CMD ["node", "--disable-warning=ExperimentalWarning", "--enable-source-maps", "server.mjs"]
