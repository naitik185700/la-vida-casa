FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/api/package.json ./apps/api/
RUN npm install --workspace=apps/api --no-audit --no-fund

COPY apps/api ./apps/api
COPY assets ./assets
RUN npx --workspace=apps/api prisma generate
RUN npm run build --workspace=apps/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/assets ./assets

EXPOSE 4000
CMD ["sh", "-c", "npx --workspace=apps/api prisma migrate deploy && npx --workspace=apps/api tsx apps/api/prisma/seed.ts && node apps/api/dist/src/main"]
