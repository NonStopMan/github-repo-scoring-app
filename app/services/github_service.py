"""GitHub API client service"""

import logging
from datetime import datetime
from typing import List, Optional
import httpx
from fastapi import HTTPException, status

from app.core.config import settings
from app.models.repository import Repository

logger = logging.getLogger(__name__)


class GitHubService:
    """Service for interacting with GitHub API"""

    def __init__(self):
        self.api_url = settings.github_api_url
        self.timeout = settings.github_api_timeout / 1000  # Convert to seconds
        self.headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

        if settings.github_token:
            self.headers["Authorization"] = f"Bearer {settings.github_token}"
            logger.info("GitHub client initialized with authentication")
        else:
            logger.info("GitHub client initialized without authentication")

    async def search_repositories(
        self,
        created_after: datetime,
        language: Optional[str] = None,
        limit: int = 30,
        sort: str = "stars"
    ) -> List[Repository]:
        """Search repositories based on criteria"""
        try:
            query = self._build_search_query(created_after, language)
            logger.debug(f"Searching GitHub with query: {query}")

            params = {
                "q": query,
                "sort": sort,
                "order": "desc",
                "per_page": min(limit, 100)
            }

            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(
                    f"{self.api_url}/search/repositories",
                    headers=self.headers,
                    params=params
                )

                if response.status_code != 200:
                    self._handle_error(response)

                data = response.json()
                logger.info(
                    f"Found {len(data['items'])} repositories "
                    f"(total: {data['total_count']})"
                )

                # Log rate limit info
                self._log_rate_limit(response.headers)

                return [self._transform_repository(item) for item in data["items"]]

        except httpx.RequestError as e:
            logger.error(f"Request error searching repositories: {e}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to connect to GitHub API"
            )

    async def get_rate_limit_status(self) -> dict:
        """Get current rate limit status"""
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(
                    f"{self.api_url}/rate_limit",
                    headers=self.headers
                )

                if response.status_code == 200:
                    data = response.json()
                    core = data["resources"]["core"]
                    return {
                        "limit": core["limit"],
                        "remaining": core["remaining"],
                        "reset": datetime.fromtimestamp(core["reset"])
                    }
                else:
                    logger.error("Failed to fetch rate limit status")
                    return {"limit": 0, "remaining": 0, "reset": datetime.now()}

        except Exception as e:
            logger.error(f"Error fetching rate limit: {e}")
            return {"limit": 0, "remaining": 0, "reset": datetime.now()}

    def _build_search_query(
        self,
        created_after: datetime,
        language: Optional[str] = None
    ) -> str:
        """Build GitHub search query string"""
        parts = []

        # Created date filter
        date_str = created_after.strftime("%Y-%m-%d")
        parts.append(f"created:>={date_str}")

        # Language filter
        if language:
            parts.append(f"language:{language}")

        return " ".join(parts)

    def _transform_repository(self, gh_repo: dict) -> Repository:
        """Transform GitHub API response to internal Repository model"""
        return Repository(
            name=gh_repo["name"],
            full_name=gh_repo["full_name"],
            owner=gh_repo["owner"]["login"],
            description=gh_repo.get("description"),
            stars=gh_repo["stargazers_count"],
            forks=gh_repo["forks_count"],
            watchers=gh_repo["watchers_count"],
            open_issues=gh_repo["open_issues_count"],
            language=gh_repo.get("language"),
            created_at=datetime.fromisoformat(
                gh_repo["created_at"].replace("Z", "+00:00")
            ),
            updated_at=datetime.fromisoformat(
                gh_repo["updated_at"].replace("Z", "+00:00")
            ),
            url=gh_repo["html_url"],
            homepage=gh_repo.get("homepage"),
            score=0.0
        )

    def _log_rate_limit(self, headers: dict) -> None:
        """Log GitHub API rate limit information"""
        limit = headers.get("x-ratelimit-limit")
        remaining = headers.get("x-ratelimit-remaining")
        reset = headers.get("x-ratelimit-reset")

        if limit and remaining:
            logger.debug(f"GitHub API rate limit: {remaining}/{limit} remaining")

            if int(remaining) < 10:
                reset_date = datetime.fromtimestamp(int(reset))
                logger.warning(
                    f"Low rate limit! Only {remaining} requests remaining. "
                    f"Resets at {reset_date.isoformat()}"
                )

    def _handle_error(self, response: httpx.Response) -> None:
        """Handle GitHub API errors"""
        status_code = response.status_code

        try:
            message = response.json().get("message", response.text)
        except:
            message = response.text

        logger.error(f"GitHub API error ({status_code}): {message}")

        if status_code == 401:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="GitHub API authentication failed. Check your token."
            )
        elif status_code == 403:
            if "rate limit" in message.lower():
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="GitHub API rate limit exceeded. Please try again later or add a GitHub token."
                )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="GitHub API access forbidden"
            )
        elif status_code == 422:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid search query parameters"
            )
        elif status_code == 503:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="GitHub API is temporarily unavailable"
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"GitHub API error: {message}"
            )
