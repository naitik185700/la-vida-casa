FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
RUN npm install --workspace=apps/web --no-audit --no-fund

COPY apps/web ./apps/web
ARG NEXT_PUBLIC_API_URL=/api/v1
ARG INTERNAL_API_URL=http://api:4000/api/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV INTERNAL_API_URL=$INTERNAL_API_URL
RUN npm run build --workspace=apps/web

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV INTERNAL_API_URL=http://api:4000/api/v1

RUN apk add --no-cache wget

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/web/package.json ./apps/web/package.json
COPY --from=builder /app/apps/web/next.config.mjs ./apps/web/next.config.mjs
COPY --from=builder /app/apps/web/.next ./apps/web/.next
COPY --from=builder /app/apps/web/public ./apps/web/public

EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --retries=5 --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/login || exit 1

CMD ["npm", "run", "start", "--workspace=apps/web"]
