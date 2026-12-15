FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY FrontEnd/package.json FrontEnd/package.json

RUN npm ci --workspace=@sdgpd/contracts --workspace=distribuidoragestion --include-workspace-root

COPY packages/contracts ./packages/contracts
COPY FrontEnd ./FrontEnd

ARG VITE_API_MODE=http
ARG VITE_API_BASE_URL=/api
ARG VITE_HTTP_SERVICES=auth,session,users,roles,branches,clients,innov

ENV VITE_API_MODE=$VITE_API_MODE
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_HTTP_SERVICES=$VITE_HTTP_SERVICES

RUN npm run build -w @sdgpd/contracts && npm run build -w distribuidoragestion

FROM nginx:1.27-alpine
COPY FrontEnd/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/FrontEnd/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:80/ || exit 1
