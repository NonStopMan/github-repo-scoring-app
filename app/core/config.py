"""Application configuration"""

from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    """Application settings"""

    # Application
    app_name: str = "GitHub Repository Scorer"
    app_version: str = "1.0.0"
    port: int = 8000
    environment: str = "development"

    # GitHub API
    github_token: Optional[str] = None
    github_api_url: str = "https://api.github.com"
    github_api_timeout: int = 10000

    # Redis
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: Optional[str] = None
    redis_db: int = 0

    # Cache TTLs (in seconds)
    baseline_cache_ttl: int = 86400  # 24 hours
    query_cache_ttl: int = 3600  # 1 hour

    # CORS
    allowed_origins: str = "*"

    # Rate limiting
    rate_limit_requests: int = 100
    rate_limit_window: int = 60  # seconds

    class Config:
        env_file = ".env"
        case_sensitive = False


settings = Settings()
