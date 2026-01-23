#!/bin/bash

echo "🌌 Stopping Aurora..."
docker-compose down --remove-orphans

echo "🔨 Rebuilding and starting Aurora..."
docker-compose up --build
