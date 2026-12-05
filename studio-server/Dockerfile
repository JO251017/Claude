FROM node:22-slim
WORKDIR /app
COPY server.js ./
COPY public ./public
ENV NODE_ENV=production DATA_DIR=/data TRUST_PROXY=1 PORT=3000
VOLUME /data
EXPOSE 3000
CMD ["node", "server.js"]
