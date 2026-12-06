# API server (Express + PostgreSQL + online co-op WebSocket relay).

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Scripts skipped: the postinstall only copies MediaPipe files for the frontend.
RUN npm ci --ignore-scripts
COPY server ./server
RUN npm run server:build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/server/dist ./server/dist
USER node
EXPOSE 3001
# Pending database migrations run on start.
CMD ["node", "server/dist/index.js"]
