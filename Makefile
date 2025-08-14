# Puppeteer API v3.0.0 - Development & Deployment Helper

# Variables
IMAGE_NAME := your-username/puppeteer-api
VERSION := 3.0.0
CONTAINER_NAME := puppeteer-api

# Colors for output
RED := \033[0;31m
GREEN := \033[0;32m
YELLOW := \033[0;33m
BLUE := \033[0;34m
NC := \033[0m # No Color

.PHONY: help build run stop clean test lint dev prod logs health

# Default target
help: ## Show this help message
	@echo "$(BLUE)Puppeteer API v$(VERSION) - Available Commands:$(NC)"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "$(GREEN)%-15s$(NC) %s\n", $$1, $$2}'

# Development
build: ## Build Docker image
	@echo "$(YELLOW)Building Docker image...$(NC)"
	docker build -t $(IMAGE_NAME):$(VERSION) -t $(IMAGE_NAME):latest .
	@echo "$(GREEN)✅ Build completed!$(NC)"

dev: ## Run in development mode
	@echo "$(YELLOW)Starting development environment...$(NC)"
	docker-compose -f docker-compose.yml up -d
	@echo "$(GREEN)✅ Development environment started!$(NC)"
	@echo "$(BLUE)API available at: http://localhost:8000$(NC)"

run: ## Run container with basic settings
	@echo "$(YELLOW)Starting Puppeteer API...$(NC)"
	docker run -d \
		--name $(CONTAINER_NAME) \
		-p 8000:8000 \
		-e "SALT=dev-salt-change-in-production" \
		--restart unless-stopped \
		$(IMAGE_NAME):latest
	@echo "$(GREEN)✅ Container started!$(NC)"

stop: ## Stop and remove container
	@echo "$(YELLOW)Stopping container...$(NC)"
	-docker stop $(CONTAINER_NAME)
	-docker rm $(CONTAINER_NAME)
	@echo "$(GREEN)✅ Container stopped!$(NC)"

clean: ## Clean up containers and images
	@echo "$(YELLOW)Cleaning up...$(NC)"
	-docker stop $(CONTAINER_NAME)
	-docker rm $(CONTAINER_NAME)
	-docker rmi $(IMAGE_NAME):$(VERSION) $(IMAGE_NAME):latest
	docker system prune -f
	@echo "$(GREEN)✅ Cleanup completed!$(NC)"

# Testing & Quality
test: ## Run tests
	@echo "$(YELLOW)Running tests...$(NC)"
	cd resources/root/puppeteer-api && npm test
	@echo "$(GREEN)✅ Tests completed!$(NC)"

lint: ## Run linting
	@echo "$(YELLOW)Running linter...$(NC)"
	cd resources/root/puppeteer-api && npm run lint
	@echo "$(GREEN)✅ Linting completed!$(NC)"

# Production
prod: ## Deploy to production
	@echo "$(YELLOW)Deploying to production...$(NC)"
	docker-compose -f docker-compose.yml --profile with-nginx up -d
	@echo "$(GREEN)✅ Production deployment completed!$(NC)"

# Monitoring
logs: ## Show container logs
	docker logs -f $(CONTAINER_NAME)

health: ## Check container health
	@echo "$(YELLOW)Checking health...$(NC)"
	@curl -s http://localhost:8000/health | jq . || echo "$(RED)❌ Health check failed$(NC)"
	@curl -s http://localhost:8000/status | jq . || echo "$(RED)❌ Status check failed$(NC)"

# Docker Hub
push: build ## Build and push to Docker Hub
	@echo "$(YELLOW)Pushing to Docker Hub...$(NC)"
	docker push $(IMAGE_NAME):$(VERSION)
	docker push $(IMAGE_NAME):latest
	@echo "$(GREEN)✅ Push completed!$(NC)"

# Multi-platform build
buildx: ## Build for multiple platforms
	@echo "$(YELLOW)Building for multiple platforms...$(NC)"
	docker buildx build --platform linux/amd64,linux/arm64 \
		-t $(IMAGE_NAME):$(VERSION) \
		-t $(IMAGE_NAME):latest \
		--push .
	@echo "$(GREEN)✅ Multi-platform build completed!$(NC)"

# Quick commands
quick-test: build run ## Build, run and test quickly
	@sleep 5
	@make health
	@make stop

install: ## Install dependencies
	@echo "$(YELLOW)Installing dependencies...$(NC)"
	cd resources/root/puppeteer-api && npm install
	@echo "$(GREEN)✅ Dependencies installed!$(NC)"

# Examples
examples: ## Show usage examples
	@echo "$(BLUE)Usage Examples:$(NC)"
	@echo ""
	@echo "$(GREEN)1. Basic scraping:$(NC)"
	@echo "curl -X POST http://localhost:8000/scrape \\"
	@echo "  -H 'Content-Type: application/json' \\"
	@echo "  -d '{\"url\": \"http://example.com\", \"selector\": \"h1\", \"hash\": \"your-hash\"}'"
	@echo ""
	@echo "$(GREEN)2. PDF generation:$(NC)"
	@echo "curl -X POST http://localhost:8000/generate-pdf \\"
	@echo "  -H 'Content-Type: application/json' \\"
	@echo "  -d '{\"url\": \"http://example.com\", \"hash\": \"your-hash\"}' \\"
	@echo "  --output page.pdf"
	@echo ""
	@echo "$(GREEN)3. Screenshot:$(NC)"
	@echo "curl -X POST http://localhost:8000/screenshot \\"
	@echo "  -H 'Content-Type: application/json' \\"
	@echo "  -d '{\"url\": \"http://example.com\", \"hash\": \"your-hash\"}' \\"
	@echo "  --output screenshot.png"
