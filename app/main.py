"""FastAPI application entry point"""

import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.core.config import settings
from app.api import api_router
from app.api.health import router as health_router
from app.utils.dependencies import get_cache_service

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan events"""
    # Startup
    logger.info("Starting up GitHub Repository Scorer API")

    # Initialize cache service
    cache_service = await get_cache_service()
    logger.info("Cache service initialized")

    yield

    # Shutdown
    logger.info("Shutting down...")
    if cache_service:
        await cache_service.disconnect()
    logger.info("Shutdown complete")


# Create FastAPI application
app = FastAPI(
    title="GitHub Repository Scorer API",
    description=(
        "A scalable backend application for scoring GitHub repositories based on popularity metrics. "
        "The scoring algorithm combines stars (50%), forks (30%), and recency (20%) with intelligent normalization."
    ),
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins.split(",") if settings.allowed_origins != "*" else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# GZip compression
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Include routers
app.include_router(health_router)
app.include_router(api_router, prefix="/api")


@app.get("/", tags=["root"])
async def root():
    """Root endpoint - API information"""
    return {
        "name": settings.app_name,
        "version": settings.app_version,
        "description": "GitHub Repository Scorer API",
        "docs": "/api/docs",
        "health": "/health",
        "endpoints": {
            "search": "/api/repositories/score",
            "health": "/health",
            "detailed_health": "/health/detailed"
        }
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=settings.port,
        reload=settings.environment == "development",
        log_level="info"
    )
