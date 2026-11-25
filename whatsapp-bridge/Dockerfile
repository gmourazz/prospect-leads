FROM node:22-slim

# Baileys pulls one dependency straight from GitHub (git+ssh), so the image
# needs git, and ssh is rewritten to https because there is no key in here.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src

ENV NODE_ENV=production
CMD ["node", "src/index.js"]
