FROM node:24-alpine AS base

WORKDIR /usr/src/app

FROM base AS dependencies

COPY package.json package-lock.json* ./

RUN npm ci --omit=dev

FROM base AS builder

COPY package.json package-lock.json* ./

RUN npm ci

COPY . .

RUN npm run build

FROM node:24-alpine AS production

ENV NODE_ENV=production

WORKDIR /usr/src/app

COPY --from=builder /usr/src/app/dist ./dist

COPY --from=dependencies /usr/src/app/node_modules ./node_modules

COPY --chown=node:node package.json .

EXPOSE 3000

CMD ["node", "dist/main"]
