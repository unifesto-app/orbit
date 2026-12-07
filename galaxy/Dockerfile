# Built from the repo root: docker build -f galaxy/Dockerfile .
FROM node:24-slim
RUN corepack enable
WORKDIR /repo
COPY . .
# pnpm's package store is kept between builds, so a rebuilt image installs from disk instead of the network.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store --filter @orbit/galaxy...
RUN pnpm --filter @orbit/galaxy build
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
WORKDIR /repo/galaxy
CMD ["pnpm", "exec", "next", "start", "-p", "3000"]
