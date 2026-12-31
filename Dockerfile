# The game is static files: built and tested once, on the machine's own platform whatever the
# image is for, then served by nginx. The last stage runs nothing, so an image for another
# platform needs no emulation.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# No image without passing tests.
RUN npm test && npm run build

# Runs as an ordinary user, and listens on 8080.
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
