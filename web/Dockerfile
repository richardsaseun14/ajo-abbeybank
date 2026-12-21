# Built from the repo root (see docker-compose.yml): the web app needs the shared package too.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci --workspace web --workspace shared
COPY shared shared
COPY web web
RUN npm run build --workspace web

# Only the built files ship: nginx serves them and passes /api on to the API.
FROM nginx:1.27-alpine
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80
