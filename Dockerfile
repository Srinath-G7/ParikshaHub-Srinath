FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* tsconfig.base.json vitest.config.ts ./
COPY packages ./packages
COPY apps ./apps
COPY services ./services
COPY workers ./workers
COPY simulators ./simulators
COPY scenarios ./scenarios
RUN npm install && npm run build
ENV NODE_ENV=production
CMD ["node", "apps/gateway/dist/index.js"]
