FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci 2>/dev/null || npm install
COPY tsconfig.json ./
COPY src ./src
ARG GITHUB_SHA=unknown
ENV GITHUB_SHA=$GITHUB_SHA
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ARG GITHUB_SHA=unknown
ENV NODE_ENV=production
ENV GITHUB_SHA=$GITHUB_SHA
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev 2>/dev/null || npm install --omit=dev
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
EXPOSE 8080
USER node
CMD ["node", "dist/index.js"]