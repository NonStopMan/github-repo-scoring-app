"""API routes"""

from fastapi import APIRouter
from .repositories import router as repositories_router
from .health import router as health_router

api_router = APIRouter()

# Include routers
api_router.include_router(repositories_router, prefix="/repositories", tags=["repositories"])
api_router.include_router(health_router, tags=["health"])

__all__ = ["api_router"]
