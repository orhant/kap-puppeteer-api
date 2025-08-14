#!/usr/bin/env bash

# Enhanced health check for puppeteer-api v3.0.0
# Checks both /health and /status endpoints

set -e

# Check if the service is responding
if ! wget -qO - --timeout=5 'http://localhost:8000/health' | grep '"status":"OK"' > /dev/null 2>&1; then
    echo "Health check failed: /health endpoint not responding"
    exit 1
fi

# Check if all features are available
if ! wget -qO - --timeout=5 'http://localhost:8000/status' | grep '"status":"OK"' > /dev/null 2>&1; then
    echo "Health check failed: /status endpoint not responding"
    exit 1
fi

echo "Health check passed"
exit 0
