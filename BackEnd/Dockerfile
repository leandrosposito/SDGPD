FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY BackEnd/package.json BackEnd/package.json

RUN npm ci --workspace=@sdgpd/contracts --workspace=@sdgpd/backend --include-workspace-root

COPY packages/contracts ./packages/contracts
COPY BackEnd ./BackEnd

RUN npm run build -w @sdgpd/backend

FROM node:24-alpine
WORKDIR /app/BackEnd
ENV NODE_ENV=production

COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/packages/contracts /app/packages/contracts
COPY --from=builder /app/BackEnd/package.json ./package.json
COPY --from=builder /app/BackEnd/dist ./dist
COPY --from=builder /app/BackEnd/drizzle ./drizzle
COPY --from=builder /app/BackEnd/scripts ./scripts

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "dist/main.js"]
