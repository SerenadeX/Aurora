FROM node:20-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --legacy-peer-deps

COPY . .

EXPOSE 3000

# Disable HMR WebSocket — the container port differs from the host-mapped port,
# causing constant ws://localhost:3000/ws errors in the browser console.
ENV WDS_SOCKET_PORT=0
ENV FAST_REFRESH=false

CMD ["npm", "start"]
