# Built from the repo root: docker build -f api/Dockerfile .
FROM node:24-slim
RUN corepack enable
WORKDIR /repo
COPY . .
# pnpm's package store is kept between builds, so a rebuilt image installs from disk instead of the network.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store --filter @orbit/api...
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
WORKDIR /repo/api
CMD ["node", "--experimental-strip-types", "--import", "./src/instrument.ts", "src/server.ts"]
