# --- Build stage: compile the Vite app ---
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies first so this layer is cached when only source changes.
# scripts/ is needed because postinstall copies the MediaPipe WASM files.
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci

COPY . .
RUN npm run build

# --- Runtime stage: serve the static build with nginx ---
FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
