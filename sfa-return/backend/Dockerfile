# Backend Dockerfile - Bun + Hono
FROM oven/bun:1.1-alpine AS base

WORKDIR /app

# Install dependencies
COPY package.json bun.lockb* ./
RUN bun install --frozen-lockfile

# Copy source
COPY src ./src
COPY tsconfig.json ./

# Expose port
EXPOSE 3000

# Run
CMD ["bun", "run", "dev"]