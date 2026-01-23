#!/bin/bash

# Traefik Redis Configuration for Aurora
# Usage: ./traefik-redis-setup.sh [REDIS_HOST] [REDIS_PORT] [REDIS_PASSWORD]
#
# This script configures Traefik via Redis to route:
# - aurora.lyk.pw -> tokyo3 (10.0.0.210)
#   - / -> client (port 30016)
#   - /api/* -> api (port 30017)
#   - /socket.io/* -> api (port 30017) with WebSocket support

REDIS_HOST="${1:-localhost}"
REDIS_PORT="${2:-6379}"
REDIS_PASSWORD="${3:-}"

DOMAIN="aurora.lyk.pw"
BACKEND_IP="10.0.0.210"
CLIENT_PORT="30016"
API_PORT="30017"

echo "Configuring Traefik routes for $DOMAIN via Redis at $REDIS_HOST:$REDIS_PORT"

# Function to set Redis key
redis_set() {
    if [ -n "$REDIS_PASSWORD" ]; then
        redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" -a "$REDIS_PASSWORD" --no-auth-warning SET "$1" "$2"
    else
        redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SET "$1" "$2"
    fi
}

# Router: Main HTTPS router for the domain
redis_set "traefik/http/routers/aurora/rule" "Host(\`${DOMAIN}\`)"
redis_set "traefik/http/routers/aurora/entrypoints/0" "websecure"
redis_set "traefik/http/routers/aurora/tls" "true"
redis_set "traefik/http/routers/aurora/tls/certresolver" "letsencrypt"
redis_set "traefik/http/routers/aurora/service" "aurora-client"

# Router: API routes
redis_set "traefik/http/routers/aurora-api/rule" "Host(\`${DOMAIN}\`) && PathPrefix(\`/api\`)"
redis_set "traefik/http/routers/aurora-api/entrypoints/0" "websecure"
redis_set "traefik/http/routers/aurora-api/tls" "true"
redis_set "traefik/http/routers/aurora-api/tls/certresolver" "letsencrypt"
redis_set "traefik/http/routers/aurora-api/service" "aurora-api"
redis_set "traefik/http/routers/aurora-api/priority" "100"

# Router: Socket.IO routes (needs higher priority)
redis_set "traefik/http/routers/aurora-socketio/rule" "Host(\`${DOMAIN}\`) && PathPrefix(\`/socket.io\`)"
redis_set "traefik/http/routers/aurora-socketio/entrypoints/0" "websecure"
redis_set "traefik/http/routers/aurora-socketio/tls" "true"
redis_set "traefik/http/routers/aurora-socketio/tls/certresolver" "letsencrypt"
redis_set "traefik/http/routers/aurora-socketio/service" "aurora-api"
redis_set "traefik/http/routers/aurora-socketio/priority" "110"

# Service: Client (frontend)
redis_set "traefik/http/services/aurora-client/loadbalancer/servers/0/url" "http://${BACKEND_IP}:${CLIENT_PORT}"

# Service: API (backend)
redis_set "traefik/http/services/aurora-api/loadbalancer/servers/0/url" "http://${BACKEND_IP}:${API_PORT}"

echo ""
echo "Done! Traefik should now route:"
echo "  https://${DOMAIN}/           -> http://${BACKEND_IP}:${CLIENT_PORT}"
echo "  https://${DOMAIN}/api/*      -> http://${BACKEND_IP}:${API_PORT}"
echo "  https://${DOMAIN}/socket.io/* -> http://${BACKEND_IP}:${API_PORT}"
echo ""
echo "To verify, run:"
if [ -n "$REDIS_PASSWORD" ]; then
    echo "  redis-cli -h $REDIS_HOST -p $REDIS_PORT -a 'YOUR_PASSWORD' KEYS 'traefik/http/*aurora*'"
else
    echo "  redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS 'traefik/http/*aurora*'"
fi
