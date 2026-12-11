# Funnld as a small production image: Next's standalone server and its
# static files. The data lives in /app/data (mount a volume there).

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public settings are fixed at build time (src/pipeline/config.ts).
ARG NEXT_PUBLIC_PIPELINE_CURRENCY=""
ARG NEXT_PUBLIC_PIPELINE_TIME_ZONE=""
ARG NEXT_PUBLIC_PIPELINE_LOCALE=""
ENV NEXT_PUBLIC_PIPELINE_CURRENCY=$NEXT_PUBLIC_PIPELINE_CURRENCY \
    NEXT_PUBLIC_PIPELINE_TIME_ZONE=$NEXT_PUBLIC_PIPELINE_TIME_ZONE \
    NEXT_PUBLIC_PIPELINE_LOCALE=$NEXT_PUBLIC_PIPELINE_LOCALE \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    PIPELINE_DATA_DIR=/app/data
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# A new volume takes this folder's owner, so the app can write to it.
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
