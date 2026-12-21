FROM node:24-alpine AS sk-build
WORKDIR /usr/src/app

ARG TZ=Europe/Berlin
RUN apk --no-cache add curl tzdata
RUN cp /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /usr/src/app

ARG TZ=Europe/Berlin
RUN apk --no-cache add curl tzdata
RUN cp /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

COPY --from=sk-build /usr/src/app/package.json /usr/src/app/package.json
COPY --from=sk-build /usr/src/app/package-lock.json /usr/src/app/package-lock.json
RUN npm ci --omit=dev

COPY --from=sk-build /usr/src/app/build /usr/src/app/build
COPY --from=sk-build /usr/src/app/drizzle /usr/src/app/drizzle
RUN mkdir -p /data

ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "build/index.js"]
