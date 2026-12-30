FROM oven/bun:1 AS build
# What node-gyp needs (https://github.com/nodejs/node-gyp#on-unix): on a Raspberry (arm64, #378)
# a native module without a prebuilt binary is compiled here (it was bufferutil, for Telegram, until
# #553; kept until a Raspberry build shows none is left). Only to build.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /app
# The repository's workspaces (#253): the shared package, and the cloud's package.json only, so
# that the lockfile matches; only this app's dependencies are installed.
COPY package.json bun.lock ./
COPY packages/comun/package.json packages/comun/
COPY nube/package.json nube/
RUN bun install --frozen-lockfile --filter jellycartoon
COPY . .
# Real values are injected at runtime; the build only needs them to be present.
RUN DATABASE_URL=postgres://build/build ORIGIN=http://localhost BETTER_AUTH_SECRET=build bun run build

FROM oven/bun:1-slim
# mpv, snapserver, snapclient and pulseaudio are only for the optional Snapcast services of
# compose.prod.yaml, which run this same image with another command; pulseaudio-utils (paplay), for the app to say the
# satellites' answers there. poppler-utils: a bill's PDF read by its text (#232). libarchive-tools
# (bsdtar): a game's `.zip` or `.7z`, to make its video (#817).
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ffmpeg mpv snapserver snapclient pulseaudio pulseaudio-utils \
	poppler-utils libarchive-tools \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/build ./build
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts ./scripts
# For the snapserver service, which runs this image: inside it, so that it is still there when WUD
# recreates the container (#20).
COPY deploy/snapserver.conf /etc/jellycartoon/snapserver.conf
COPY deploy/pulse.pa /etc/jellycartoon/pulse.pa
# The control script of the house's source (#751): where snapserver looks for them by name.
COPY --chmod=755 deploy/snapserver-plugin.ts /usr/share/snapserver/plug-ins/meta_jellycartoon.ts
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
ENV NODE_ENV=production PORT=3000
# Bodies up to 10 MB (adapter-node's default is 512 KB): a road mode's photo can be more (#81). In the
# image, not in each house's compose.
ENV BODY_SIZE_LIMIT=10M
# Stopping: adapter-node waits this long for open connections (the TVs' and phones' live state,
# SSE, never end by themselves) before closing them. Docker kills the container after 10 s, and
# a container killed while Docker itself stops may not come back up (#228).
ENV SHUTDOWN_TIMEOUT=3
# The release (`1.2.0`) or the commit (`sha-…`): GitHub Actions passes it (#20).
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
EXPOSE 3000
# WUD keeps an update only once the new container is healthy, and goes back otherwise (#20). Long
# enough at first for the migrations. The Snapcast services run this image with another command and
# turn it off in compose.prod.yaml.
HEALTHCHECK --interval=30s --timeout=5s --start-period=2m --retries=3 \
	CMD ["bun", "-e", "fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Migrate first; the app only starts if that succeeds.
CMD ["sh", "-c", "bun scripts/migrate.ts && exec bun build/index.js"]
