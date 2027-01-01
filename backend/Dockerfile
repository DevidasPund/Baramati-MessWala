FROM node:20-slim

# Prisma requires OpenSSL & CA certificates on Debian slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies and generate Prisma Client before pruning devDependencies
COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci \
  && npx prisma generate \
  && npm prune --omit=dev \
  && npm cache clean --force

# Copy application source
COPY src ./src

# Ensure non-root user can write ephemeral temp/backup files if needed
RUN chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["node", "src/server.js"]
