"""Repository API endpoints"""

import logging
import time
from typing import Optional
from datetime import datetime
from fastapi import APIRouter, Depends, Query, HTTPException, status

from app.models.repository import (
    SearchRepositoriesRequest,
    SearchRepositoriesResponse,
    ScoredRepository,
    Metadata
)
from app.services import GitHubService, ScoringService, CacheService, BaselineService
from app.utils.dependencies import (
    get_github_service,
    get_scoring_service,
    get_cache_service,
    get_baseline_service
)
from app.core.config import settings

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get(
    "/score",
    response_model=SearchRepositoriesResponse,
    summary="Search and score GitHub repositories",
    description="Fetches repositories from GitHub based on criteria and calculates popularity scores"
)
async def search_and_score(
    created_after: datetime = Query(
        ...,
        alias="createdAfter",
        description="Filter repositories created after this date"
    ),
    language: Optional[str] = Query(
        None,
        description="Filter by programming language"
    ),
    limit: int = Query(
        30,
        ge=1,
        le=100,
        description="Maximum number of results to return"
    ),
    sort: str = Query(
        "stars",
        regex="^(stars|forks|updated)$",
        description="Sort field (stars, forks, or updated)"
    ),
    github_service: GitHubService = Depends(get_github_service),
    scoring_service: ScoringService = Depends(get_scoring_service),
    cache_service: CacheService = Depends(get_cache_service),
    baseline_service: BaselineService = Depends(get_baseline_service)
):
    """Search and score GitHub repositories"""
    logger.info(
        f"Searching repositories: createdAfter={created_after}, "
        f"language={language}, limit={limit}"
    )

    start_time = time.time()

    # Generate cache key
    cache_key = _generate_cache_key(created_after, language, limit, sort)

    # Try cache first
    cached_result = await cache_service.get(cache_key)
    if cached_result:
        query_time_ms = int((time.time() - start_time) * 1000)
        logger.info(f"Returning cached result (query time: {query_time_ms}ms)")

        # Update metadata for cached response
        cached_result["metadata"]["cached"] = True
        cached_result["metadata"]["query_time_ms"] = query_time_ms

        return SearchRepositoriesResponse(**cached_result)

    # Search GitHub
    repositories = await github_service.search_repositories(
        created_after=created_after,
        language=language,
        limit=limit,
        sort=sort
    )

    # Score repositories
    scored_repositories = await scoring_service.score_repositories(repositories)

    # Get baselines for metadata
    baselines = await baseline_service.get_baselines()

    query_time_ms = int((time.time() - start_time) * 1000)

    # Build response
    response_data = {
        "data": [repo.model_dump() for repo in scored_repositories],
        "metadata": {
            "total": len(scored_repositories),
            "limit": limit,
            "cached": False,
            "query_time_ms": query_time_ms,
            "normalization": {
                "method": baselines["source"],
                "max_stars": baselines["max_stars"],
                "max_forks": baselines["max_forks"]
            }
        }
    }

    # Cache the result
    await cache_service.set(cache_key, response_data, settings.query_cache_ttl)

    logger.info(f"Query completed in {query_time_ms}ms")

    return SearchRepositoriesResponse(**response_data)


@router.delete(
    "/cache",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Clear all repository caches",
    description="Invalidates all cached repository search results"
)
async def clear_cache(
    cache_service: CacheService = Depends(get_cache_service)
):
    """Clear all repository caches"""
    logger.info("Clearing all repository caches")
    await cache_service.clear_pattern("repositories:*")
    return None


def _generate_cache_key(
    created_after: datetime,
    language: Optional[str],
    limit: int,
    sort: str
) -> str:
    """Generate cache key for search parameters"""
    date_str = created_after.strftime("%Y-%m-%d")
    lang_str = language or "all"
    return f"repositories:{date_str}:{lang_str}:{limit}:{sort}"
