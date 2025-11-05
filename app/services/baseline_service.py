"""Baseline configuration service for normalization"""

import logging
from typing import Dict
import httpx

from app.core.config import settings
from app.services.cache_service import CacheService

logger = logging.getLogger(__name__)


class BaselineService:
    """Service for fetching and caching baseline normalization values"""

    BASELINE_CACHE_KEY = "baselines:github"

    # Fallback baselines if GitHub API fails
    FALLBACK_BASELINES = {
        "max_stars": 100000,
        "max_forks": 50000,
        "source": "fallback"
    }

    def __init__(self, cache_service: CacheService):
        self.cache_service = cache_service

    async def get_baselines(self) -> Dict[str, any]:
        """Get baseline values (cached or fetch from GitHub)"""
        # Try cache first
        cached = await self.cache_service.get(self.BASELINE_CACHE_KEY)
        if cached:
            logger.debug("Using cached baselines")
            return cached

        # Fetch from GitHub
        baselines = await self._fetch_baselines_from_github()

        # Cache the baselines
        await self.cache_service.set(
            self.BASELINE_CACHE_KEY,
            baselines,
            settings.baseline_cache_ttl
        )

        return baselines

    async def _fetch_baselines_from_github(self) -> Dict[str, any]:
        """Fetch baseline values from GitHub's top repositories"""
        try:
            logger.info("Fetching baselines from GitHub API")

            headers = {
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
            }

            if settings.github_token:
                headers["Authorization"] = f"Bearer {settings.github_token}"

            async with httpx.AsyncClient(timeout=10.0) as client:
                # Search for most starred repositories
                response = await client.get(
                    f"{settings.github_api_url}/search/repositories",
                    headers=headers,
                    params={
                        "q": "stars:>1000",
                        "sort": "stars",
                        "order": "desc",
                        "per_page": 5
                    }
                )

                if response.status_code == 200:
                    data = response.json()
                    items = data.get("items", [])

                    if items:
                        max_stars = max(item["stargazers_count"] for item in items)
                        max_forks = max(item["forks_count"] for item in items)

                        baselines = {
                            "max_stars": max_stars,
                            "max_forks": max_forks,
                            "source": "github_api"
                        }

                        logger.info(
                            f"Fetched baselines from GitHub: "
                            f"maxStars={max_stars}, maxForks={max_forks}"
                        )
                        return baselines

                logger.warning(
                    f"Failed to fetch baselines from GitHub (status: {response.status_code}), "
                    "using fallback values"
                )

        except Exception as e:
            logger.error(f"Error fetching baselines from GitHub: {e}")

        logger.info("Using fallback baselines")
        return self.FALLBACK_BASELINES

    async def refresh_baselines(self) -> Dict[str, any]:
        """Force refresh baselines from GitHub"""
        logger.info("Force refreshing baselines")
        await self.cache_service.delete(self.BASELINE_CACHE_KEY)
        return await self.get_baselines()
