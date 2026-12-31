# One container: the game server, which also serves the built web app (one origin for page and WebSocket).
# Run exactly one instance: rooms live in its memory.
FROM node:24-slim
WORKDIR /app
COPY . .
RUN npm ci && VITE_PUBLIC_URL=__ORIGIN__ npm run build -w @gursha/web
ENV NODE_ENV=production PORT=8080 STATIC_DIR=/app/apps/web/dist
EXPOSE 8080
USER node
WORKDIR /app/apps/server
CMD ["node", "--import", "tsx", "src/index.ts"]
