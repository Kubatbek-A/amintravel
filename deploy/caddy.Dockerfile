# Caddy with one extra module: rate limiting (sign-in and password change, see Caddyfile).
# Both versions pinned; raising them is a deliberate change like any dependency update.
FROM caddy:2.11.7-builder AS builder
RUN xcaddy build v2.11.7 --with github.com/mholt/caddy-ratelimit@v0.1.0

FROM caddy:2.11.7
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
