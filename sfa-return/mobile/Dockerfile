# Mobile Dockerfile - React Native (for development only)
FROM node:20-alpine AS base

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm ci

# Install React Native CLI
RUN npm install -g @react-native-community/cli

# Copy source
COPY . .

# Expose metro port
EXPOSE 8081

# Run metro bundler
CMD ["npx", "react-native", "start", "--reset-cache"]