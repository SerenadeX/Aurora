FROM node:20-alpine

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=4096"

COPY package*.json ./

RUN rm -rf node_modules package-lock.json && npm install --legacy-peer-deps

COPY . .

EXPOSE 3000

CMD ["npm", "start"]
