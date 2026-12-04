# Astra Workspace v4 — production image (same shape as ASTRA dev01's).
# Stage 1: build (type-check + tests + vite)
FROM node:22-alpine AS builder
WORKDIR /app
ENV CI=true NODE_OPTIONS=--max-old-space-size=4096
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Stage 2: serve the built files. The app calls Aureon on the SAME origin (/api/*,
# SameSite=Strict cookies), so whatever sits in front of this container must route
# /api/ to Aureon (see deploy/nginx/astra-dev02.conf).
FROM nginx:stable-alpine AS production
COPY deploy/nginx/container.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
