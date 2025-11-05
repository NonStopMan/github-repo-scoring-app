"""Health check endpoints"""

import logging
from datetime import datetime
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.services import CacheService, BaselineService
from app.utils.dependencies import get_cache_service, get_baseline_service
from app.core.config import settings

logger = logging.getLogger(__name__)
router = APIRouter()

# Store application start time
app_start_time = datetime.now()


class HealthResponse(BaseModel):
    """Basic health check response"""
    status: str
    timestamp: datetime
    uptime_seconds: float
    environment: str


class DetailedHealthResponse(BaseModel):
    """Detailed health check response"""
    status: str
    timestamp: datetime
    uptime_seconds: float
    environment: str
    redis: dict
    baselines: dict
    cache_stats: dict


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Basic health check",
    description="Returns basic application health status"
)
async def health_check():
    """Basic health check"""
    uptime = (datetime.now() - app_start_time).total_seconds()

    return HealthResponse(
        status="healthy",
        timestamp=datetime.now(),
        uptime_seconds=uptime,
        environment=settings.environment
    )


@router.get(
    "/health/detailed",
    response_model=DetailedHealthResponse,
    summary="Detailed health check",
    description="Returns detailed health including Redis status and baseline configuration"
)
async def detailed_health_check(
    cache_service: CacheService = Depends(get_cache_service),
    baseline_service: BaselineService = Depends(get_baseline_service)
):
    """Detailed health check"""
    uptime = (datetime.now() - app_start_time).total_seconds()

    # Get cache stats
    cache_stats = await cache_service.get_stats()

    # Get baselines
    baselines = await baseline_service.get_baselines()

    return DetailedHealthResponse(
        status="healthy",
        timestamp=datetime.now(),
        uptime_seconds=uptime,
        environment=settings.environment,
        redis={
            "connected": cache_stats.get("connected", False),
            "host": settings.redis_host,
            "port": settings.redis_port
        },
        baselines={
            "max_stars": baselines.get("max_stars"),
            "max_forks": baselines.get("max_forks"),
            "source": baselines.get("source")
        },
        cache_stats=cache_stats
    )
