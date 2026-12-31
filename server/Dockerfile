FROM node:24-alpine
WORKDIR /app
COPY server/index.js server/publisher.js server/store.js ./server/
USER node
ENV HOST=0.0.0.0 PORT=8787 DATABASE_PATH=/data/site.sqlite
EXPOSE 8787
CMD ["node", "server/index.js"]
