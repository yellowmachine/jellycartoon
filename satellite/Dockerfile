# The voice satellite (#223), for a Raspberry (arm64) or a PC: built from the repo's root, as it
# uses src/lib's wake word and VAD (see Dockerfile.dockerignore). Bun bundles it; Node runs it, as
# Bun's N-API still fails with onnxruntime-node.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json ./
COPY packages/comun/src/vad.ts packages/comun/src/wakeword.ts packages/comun/src/wakeword-recorder.ts packages/comun/src/wake-words.ts packages/comun/src/voice.ts packages/comun/src/own-words.ts packages/comun/src/plug-watch.ts packages/comun/src/plug-rules.ts packages/comun/src/snap-control.ts packages/comun/src/house-call.ts packages/comun/src/
COPY satellite/package.json satellite/bun.lock satellite/
RUN cd satellite && bun install --frozen-lockfile --production
COPY satellite/src satellite/src
RUN bun build satellite/src/main.ts --target=node --external onnxruntime-node --outfile satellite/dist/main.js

# Debian 13: its snapclient (0.31) is the house's snapserver's version (#296).
FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends alsa-utils snapclient \
	&& rm -rf /var/lib/apt/lists/*
# Its mix (#373), when LINE_IN or ECHO_REFERENCE is set: see the file and src/mix.ts.
COPY satellite/asound.conf /etc/asound.conf
WORKDIR /satellite
# ONNX Runtime's usage reports, off: nothing leaves the satellite but the orders.
ENV ORT_DISABLE_TELEMETRY=1
COPY satellite/package.json ./
COPY --from=build /app/satellite/node_modules ./node_modules
COPY --from=build /app/satellite/dist/main.js ./
COPY static/wakeword/melspectrogram.onnx static/wakeword/embedding_model.onnx static/wakeword/hola_casita.onnx \
	static/wakeword/alexa.onnx static/wakeword/okapi.onnx static/wakeword/ocarina.onnx static/wakeword/kusanagi.onnx static/wakeword/makoto.onnx static/wakeword/oye_alizee.onnx static/wakeword/bonjour_alizee.onnx static/wakeword/eccomi_qua.onnx static/wakeword/oye_jimena.onnx static/wakeword/juliana.onnx \
	static/wakeword/silero_vad.onnx ./models/
RUN mkdir -p /data && chown node:node /data
USER node
CMD ["node", "main.js"]
