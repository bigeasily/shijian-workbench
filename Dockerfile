# syntax=docker/dockerfile:1
# ---------- 1. 前端静态资源 ----------
FROM node:24-alpine AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY scripts ./scripts
COPY packages ./packages
COPY web ./web
RUN npm run build:web

# ---------- 2. 后端可执行 jar ----------
FROM maven:3.9-eclipse-temurin-21 AS server-build
WORKDIR /app
COPY server/pom.xml ./pom.xml
RUN mvn -B -q dependency:go-offline
COPY server/src ./src
RUN mvn -B -q -DskipTests package

# ---------- 3. 运行镜像：Nginx + Spring Boot ----------
FROM eclipse-temurin:21-jre-alpine
RUN apk add --no-cache nginx supervisor curl
COPY --from=web-build /app/dist /usr/share/nginx/html
COPY --from=server-build /app/target/shijian-server-*.jar /app/app.jar
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY deploy/supervisord.conf /etc/supervisord.conf
COPY deploy/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://127.0.0.1/ >/dev/null || exit 1
ENTRYPOINT ["/entrypoint.sh"]
