# Multi-stage build for optimized image size
FROM node:18-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY resources/root/puppeteer-api/package*.json ./

# Install dependencies
RUN npm ci --only=production && npm cache clean --force

# Production stage
FROM alpine:3.20.3

# Metadata
ENV IMAGE_NAME=puppeteer-api
ENV IMAGE_VERSION=3.0.0
LABEL docker.image.name=$IMAGE_NAME \
      image.version=$IMAGE_VERSION \
      maintainer="Lukasz Frankowski" \
      description="Advanced headless chrome scraper API with NestJS support, PDF generation, and screenshot capabilities" \
      org.opencontainers.image.source="https://github.com/your-username/docker-puppeteer-api" \
      org.opencontainers.image.version=$IMAGE_VERSION

# Security: Use non-root user
RUN addgroup -g 1001 -S puppeteer && \
    adduser -S -D -H -u 1001 -h /app -s /sbin/nologin -G puppeteer -g puppeteer puppeteer

# Install system dependencies with security updates
RUN set -x \
    && apk update \
    && apk upgrade \
    && apk add --no-cache \
        bash \
        nodejs \
        npm \
        chromium \
        nss \
        freetype \
        freetype-dev \
        harfbuzz \
        ca-certificates \
        ttf-freefont \
        dumb-init \
    && rm -rf /var/cache/apk/* \
    && rm -rf /tmp/*

# Set Chrome/Chromium executable path
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser \
    NODE_ENV=production

# Create app directory and set permissions
WORKDIR /app
RUN chown -R puppeteer:puppeteer /app

# Copy application files
COPY --chown=puppeteer:puppeteer resources/root/puppeteer-api/ ./
COPY --from=builder --chown=puppeteer:puppeteer /app/node_modules ./node_modules

# Copy scripts and set permissions
COPY --chown=puppeteer:puppeteer resources/bootstrap.sh /bootstrap.sh
COPY --chown=puppeteer:puppeteer resources/bootstrap-start.sh /bootstrap-start.sh
COPY --chown=puppeteer:puppeteer resources/bootstrap-stop.sh /bootstrap-stop.sh
COPY --chown=puppeteer:puppeteer resources/healthcheck.sh /healthcheck.sh
COPY --chown=puppeteer:puppeteer resources/usr/local/bin/puppeteer /usr/local/bin/puppeteer

RUN chmod +x /bootstrap.sh /bootstrap-start.sh /bootstrap-stop.sh /healthcheck.sh /usr/local/bin/puppeteer

# Security: Switch to non-root user
USER puppeteer

# Signal handling
STOPSIGNAL SIGTERM

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD ["/healthcheck.sh"]

# Expose ports
EXPOSE 8000

# Use dumb-init for proper signal handling
ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["/bootstrap.sh"]
