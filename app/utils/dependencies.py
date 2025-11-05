"""Dependency injection for FastAPI"""

from functools import lru_cache
from app.services import GitHubService, ScoringService, CacheService, BaselineService

# Singleton instances
_cache_service = None
_baseline_service = None
_github_service = None
_scoring_service = None


async def get_cache_service() -> CacheService:
    """Get CacheService instance"""
    global _cache_service
    if _cache_service is None:
        _cache_service = CacheService()
        await _cache_service.connect()
    return _cache_service


async def get_baseline_service() -> BaselineService:
    """Get BaselineService instance"""
    global _baseline_service
    if _baseline_service is None:
        cache_service = await get_cache_service()
        _baseline_service = BaselineService(cache_service)
    return _baseline_service


async def get_github_service() -> GitHubService:
    """Get GitHubService instance"""
    global _github_service
    if _github_service is None:
        _github_service = GitHubService()
    return _github_service


async def get_scoring_service() -> ScoringService:
    """Get ScoringService instance"""
    global _scoring_service
    if _scoring_service is None:
        baseline_service = await get_baseline_service()
        _scoring_service = ScoringService(baseline_service)
    return _scoring_service
