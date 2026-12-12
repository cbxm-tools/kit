# One image for this tool. The kit is a dependency fetched by tag (package.json), so a kit upgrade
# is a lockfile change in this repo and rebuilds only this tool.
FROM oven/bun:1.4.5-slim
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile --production
COPY . .
RUN mkdir /data && chown bun:bun /data
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
USER bun
LABEL me.cbxm.app=cbxm-tools
CMD ["bun", "src/server.ts"]
