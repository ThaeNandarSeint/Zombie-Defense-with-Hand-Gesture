# The game: static Vite build served by nginx, which also proxies /api (and the
# /api/mp WebSocket) to the backend container.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
ARG VITE_HAND_MODEL_URL
# An empty value would override the CDN default in handTracker.ts, so only pass it when set.
RUN if [ -z "$VITE_HAND_MODEL_URL" ]; then unset VITE_HAND_MODEL_URL; fi && npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
