"""Repository scoring service"""

import logging
import math
from datetime import datetime
from typing import List

from app.models.repository import Repository, ScoredRepository, ScoreBreakdown
from app.services.baseline_service import BaselineService

logger = logging.getLogger(__name__)


class ScoringService:
    """Service for calculating repository popularity scores"""

    # Scoring weights
    STAR_WEIGHT = 0.5  # 50%
    FORK_WEIGHT = 0.3  # 30%
    RECENCY_WEIGHT = 0.2  # 20%

    # Recency decay rate (0.003 = ~50% score after 230 days)
    RECENCY_DECAY_RATE = 0.003

    def __init__(self, baseline_service: BaselineService):
        self.baseline_service = baseline_service

    async def score_repositories(
        self,
        repositories: List[Repository]
    ) -> List[ScoredRepository]:
        """Score multiple repositories"""
        baselines = await self.baseline_service.get_baselines()

        logger.debug(
            f"Scoring {len(repositories)} repositories with baselines: "
            f"maxStars={baselines['max_stars']}, maxForks={baselines['max_forks']}"
        )

        scored_repos = []
        for repo in repositories:
            scored_repo = self._score_repository(
                repo,
                baselines["max_stars"],
                baselines["max_forks"]
            )
            scored_repos.append(scored_repo)

        return scored_repos

    def _score_repository(
        self,
        repo: Repository,
        max_stars: int,
        max_forks: int
    ) -> ScoredRepository:
        """Score a single repository"""
        star_score = self._calculate_star_score(repo.stars, max_stars)
        fork_score = self._calculate_fork_score(repo.forks, max_forks)
        recency_score = self._calculate_recency_score(repo.updated_at)

        total_score = (
            star_score * self.STAR_WEIGHT +
            fork_score * self.FORK_WEIGHT +
            recency_score * self.RECENCY_WEIGHT
        )

        return ScoredRepository(
            **repo.model_dump(),
            score=total_score,
            score_breakdown=ScoreBreakdown(
                star_score=star_score,
                fork_score=fork_score,
                recency_score=recency_score
            )
        )

    def _calculate_star_score(self, stars: int, max_stars: int) -> float:
        """Calculate star score using logarithmic normalization (0-1)"""
        if stars <= 0:
            return 0.0

        # Logarithmic scale to prevent extreme values from dominating
        normalized = math.log10(stars + 1) / math.log10(max_stars + 1)

        # Cap at 1.0 for repos that exceed max_stars
        return min(normalized, 1.0)

    def _calculate_fork_score(self, forks: int, max_forks: int) -> float:
        """Calculate fork score using logarithmic normalization (0-1)"""
        if forks <= 0:
            return 0.0

        # Logarithmic scale
        normalized = math.log10(forks + 1) / math.log10(max_forks + 1)

        # Cap at 1.0
        return min(normalized, 1.0)

    def _calculate_recency_score(self, updated_at: datetime) -> float:
        """Calculate recency score using exponential decay (0-1)"""
        days_since_update = self._get_days_since(updated_at)

        # Exponential decay: e^(-decay_rate × days)
        # Recent repos get score close to 1.0
        # After ~230 days: ~0.5 score
        # After ~460 days: ~0.25 score
        score = math.exp(-self.RECENCY_DECAY_RATE * days_since_update)

        return max(0.0, min(score, 1.0))

    def _get_days_since(self, date: datetime) -> float:
        """Calculate days since a given date"""
        if not date:
            logger.warning("Invalid date provided, using 0 days")
            return 0.0

        now = datetime.now(date.tzinfo) if date.tzinfo else datetime.now()
        diff = now - date
        return diff.total_seconds() / (60 * 60 * 24)

    def get_scoring_info(self) -> dict:
        """Get scoring configuration info"""
        return {
            "weights": {
                "stars": self.STAR_WEIGHT,
                "forks": self.FORK_WEIGHT,
                "recency": self.RECENCY_WEIGHT
            },
            "recency_decay_rate": self.RECENCY_DECAY_RATE,
            "half_life_days": math.log(2) / self.RECENCY_DECAY_RATE
        }
