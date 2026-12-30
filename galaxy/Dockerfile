# Built from the repo root: docker build -f galaxy/Dockerfile .
FROM node:24-slim
WORKDIR /repo
# pnpm at the version package.json names, in its own layer: a rebuilt image doesn't download it again.
COPY package.json ./
RUN corepack enable && corepack install
# No pnpm update check, and no Next.js telemetry.
ENV npm_config_update_notifier=false NEXT_TELEMETRY_DISABLED=1
COPY . .
# pnpm's package store is kept between builds, so a rebuilt image installs from disk instead of the network.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store --filter @orbit/galaxy...
RUN pnpm --filter @orbit/galaxy build
# Server errors in the log and in Sentry name the source's file and line. The maps stay in the image.
ENV NODE_ENV=production PORT=3000 NODE_OPTIONS=--enable-source-maps
EXPOSE 3000
WORKDIR /repo/galaxy
CMD ["pnpm", "exec", "next", "start", "-p", "3000"]
