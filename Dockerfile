# Imagen única: compila el frontend y el API; el API sirve el frontend y /api/* en el mismo puerto.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=build /app/apps/api/package.json ./
COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/web/dist /app/apps/web/dist
COPY --from=build /app/node_modules /app/node_modules
RUN mkdir -p /data && chown node:node /data
ENV HOME=/home/node DATABASE_PATH=/data/validador.db WEB_DIST_PATH=/app/apps/web/dist TRUST_PROXY=true PORT=8787
EXPOSE 8787
VOLUME ["/data"]
# Los volúmenes de Fly.io se montan como root: se ajusta el dueño de /data y luego se bajan privilegios.
ENTRYPOINT ["sh", "-c", "chown node:node /data && exec setpriv --reuid=node --regid=node --init-groups \"$@\"", "--"]
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
