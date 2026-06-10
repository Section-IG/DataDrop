FROM node:lts-alpine

WORKDIR /app

COPY . .

RUN apk --no-cache add curl \
    && npm install --ignore-scripts -g yarn@1.22.22 \
    && yarn install --frozen-lockfile \
    && yarn build \
    && yarn prisma generate \
    && curl -fsS https://dotenvx.sh/install.sh | sh \
    && chmod +x /app/scripts/entrypoint.sh
