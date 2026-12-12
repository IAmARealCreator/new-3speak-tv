# The app is a static SPA: vite builds dist/ and a dependency-free static server
# serves it, so the runtime image carries no npm packages at all.
FROM node:26-alpine AS build
RUN apk upgrade --no-cache
WORKDIR /app
COPY package*.json ./
# Two dependencies are local tarballs (file:vendor/*.tgz), so vendor/ has to be
# in the image before npm install runs, not after.
COPY vendor ./vendor
RUN npm install
COPY . .
RUN npm run build

FROM node:26-alpine
# The date keys the build cache so this layer installs today's OS fixes; AppJet keeps it current on deploy.
RUN echo "os-refresh 2026-12-12" && apk upgrade --no-cache
WORKDIR /app
# Only the built site and the static server ship in the final image.
COPY --from=build /app/dist ./dist
COPY --from=build /app/static-server.mjs ./static-server.mjs
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
# IMPORTANT: the server listens on 0.0.0.0 and process.env.PORT.
RUN mkdir -p /app /home/appjet && chown -R 10001:10001 /app /home/appjet
ENV HOME=/home/appjet
USER 10001:10001
CMD ["node","static-server.mjs"]
