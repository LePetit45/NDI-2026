# Production image: built site + API + MCP on one port.
# Node runs the server's TypeScript directly (type stripping), so only the site is built.
# Dependencies are installed with --ignore-scripts: none of them needs an install script on Linux.

ARG NODE_VERSION=22

# --- Build: validate the museum data, typecheck, bundle the site into dist/ ---
FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# --- Production dependencies only ---
FROM node:${NODE_VERSION}-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# --- Runtime ---
FROM node:${NODE_VERSION}-slim
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
# The server reads the museum data from src/data/ and checks that the files it names exist in public/.
COPY server ./server
COPY src/data ./src/data
COPY public ./public
COPY --from=build /app/dist ./dist
# Volume of the audience counters (compose.yaml): created here so that it belongs to the node user.
RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# Node directly (not npm) so that SIGTERM reaches the server's graceful shutdown.
CMD ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning", "server/index.ts"]
