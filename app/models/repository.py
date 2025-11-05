"""Repository models and schemas"""

from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, validator


class ScoreBreakdown(BaseModel):
    """Score breakdown for individual components"""
    star_score: float = Field(..., ge=0, le=1, description="Normalized star score (0-1)")
    fork_score: float = Field(..., ge=0, le=1, description="Normalized fork score (0-1)")
    recency_score: float = Field(..., ge=0, le=1, description="Recency score based on last update (0-1)")


class Repository(BaseModel):
    """GitHub repository information"""
    name: str = Field(..., description="Repository name")
    full_name: str = Field(..., description="Full repository name (owner/repo)")
    owner: str = Field(..., description="Repository owner")
    description: Optional[str] = Field(None, description="Repository description")
    stars: int = Field(..., ge=0, description="Number of stars")
    forks: int = Field(..., ge=0, description="Number of forks")
    watchers: int = Field(..., ge=0, description="Number of watchers")
    open_issues: int = Field(..., ge=0, description="Number of open issues")
    language: Optional[str] = Field(None, description="Primary programming language")
    created_at: datetime = Field(..., description="Repository creation date")
    updated_at: datetime = Field(..., description="Last update date")
    url: str = Field(..., description="Repository URL")
    homepage: Optional[str] = Field(None, description="Project homepage")
    score: float = Field(0.0, ge=0, le=1, description="Calculated popularity score")


class ScoredRepository(Repository):
    """Repository with popularity score and breakdown"""
    score_breakdown: ScoreBreakdown = Field(..., description="Detailed score breakdown")


class SearchRepositoriesRequest(BaseModel):
    """Request parameters for repository search"""
    created_after: datetime = Field(
        ...,
        description="Filter repositories created after this date",
        alias="createdAfter"
    )
    language: Optional[str] = Field(
        None,
        description="Filter by programming language",
        min_length=1,
        max_length=50
    )
    limit: int = Field(
        30,
        ge=1,
        le=100,
        description="Maximum number of results to return"
    )
    sort: str = Field(
        "stars",
        description="Sort field (stars, forks, or updated)",
        pattern="^(stars|forks|updated)$"
    )

    @validator("language")
    def validate_language(cls, v):
        """Validate and normalize language parameter"""
        if v:
            return v.lower().strip()
        return v

    class Config:
        populate_by_name = True


class Metadata(BaseModel):
    """Response metadata"""
    total: int = Field(..., description="Total number of results returned")
    limit: int = Field(..., description="Maximum results requested")
    cached: bool = Field(..., description="Whether results were served from cache")
    query_time_ms: int = Field(..., description="Query execution time in milliseconds")
    normalization: dict = Field(..., description="Normalization method and baselines used")


class SearchRepositoriesResponse(BaseModel):
    """Response for repository search"""
    data: List[ScoredRepository] = Field(..., description="List of scored repositories")
    metadata: Metadata = Field(..., description="Response metadata")
