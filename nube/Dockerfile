# The cloud's app (#253), built from the repository's root (compose.prod.yaml: context `..`), as
# it uses the shared package (packages/comun) through Bun's workspaces. Only what it needs goes in
# (Dockerfile.dockerignore beside this file).
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/comun/package.json packages/comun/
COPY nube/package.json nube/
RUN bun install --frozen-lockfile --filter nube
COPY packages/comun packages/comun
COPY nube nube
WORKDIR /app/nube
# Only so that the build finds them; the real ones come at runtime.
RUN DATABASE_URL=postgres://build/build AUTH_DATABASE_URL=postgres://build/build ORIGIN=http://localhost BETTER_AUTH_SECRET=build bun run build

# What runs needs only the dependencies: what is in devDependencies Vite put into the build (as
# adapter-node documents it), such as the browser's transcriber (Transformers.js, whose Node runtime
# alone is some 300 MB) or MLS (#551).
FROM oven/bun:1 AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/comun/package.json packages/comun/
COPY nube/package.json nube/
RUN bun install --frozen-lockfile --filter nube --production

FROM oven/bun:1-slim
# poppler-utils: a bill's PDF read by its text (pdftotext), or its first page as a photo (pdftoppm).
# ffmpeg: Oración's voices kept as Opus, not as Gemini's WAV (#339).
RUN apt-get update \
	&& apt-get install -y --no-install-recommends poppler-utils ffmpeg \
	&& rm -rf /var/lib/apt/lists/*
# go-pmtiles, to cut a route's map out of Spain's (#164): the binary of its official image, the
# same as jellycartoon's.
COPY --from=protomaps/go-pmtiles:v1.31.2 /go-pmtiles /usr/local/bin/pmtiles
WORKDIR /app/nube
COPY --from=deps /app/node_modules /app/node_modules
COPY --from=deps /app/nube/node_modules ./node_modules
COPY --from=build /app/nube/build ./build
COPY --from=build /app/nube/drizzle ./drizzle
COPY --from=build /app/nube/scripts ./scripts
COPY --from=build /app/nube/src/lib/server/db ./src/lib/server/db
COPY --from=build /app/nube/package.json /app/nube/server.js ./
ENV NODE_ENV=production PORT=3000
# Requests up to this (adapter-node's default, 512K): Ingresos' invoices (10 MB) and the house's AI
# through the family's key (/api/casa/ia), whose episode titles carry 75 frames.
ENV BODY_SIZE_LIMIT=16M
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=1m --retries=3 \
	CMD ["bun", "-e", "fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# The migrations as the owner (MIGRATE_DATABASE_URL), then the app as its role (DATABASE_URL).
CMD ["sh", "-c", "bun scripts/migrate.ts && exec bun server.js"]
