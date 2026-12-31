FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4380
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --chown=node:node scripts/base.mjs ./scripts/
COPY --chown=node:node db/schema.sql ./db/
USER node
EXPOSE 4380
CMD ["sh", "-c", "node scripts/base.mjs && exec node ./dist/server/entry.mjs"]
