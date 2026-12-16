FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY index.mjs provisioner-lib.mjs ./
CMD ["node", "index.mjs"]