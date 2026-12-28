# SFA Reborn backend — production image (Bun runtime, no build step).
FROM oven/bun:1
WORKDIR /app
ENV NODE_ENV=production PORT=3004
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
COPY tsconfig.json ./
RUN mkdir -p data/uploads
EXPOSE 3004
CMD ["bun", "run", "src/server.ts"]
