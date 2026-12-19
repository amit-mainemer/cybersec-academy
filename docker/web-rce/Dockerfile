FROM node:22-alpine
RUN apk add --no-cache iputils
WORKDIR /app
COPY server.js .
# the flag sits next to the app, readable by the app user, so RCE is enough to get it
RUN echo 'FLAG{real_shell_metacharacters}' > /app/flag.txt && chown -R node:node /app
USER node
EXPOSE 8080
CMD ["node", "server.js"]
