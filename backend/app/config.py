"""Application configuration loaded from environment variables.

All values come from the environment (see .env.example). No secrets are
hardcoded here.
"""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Backend settings sourced from .env / environment variables."""

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    app_name: str = "ClaimDesk API"
    environment: str = "development"

    # Database (SQLAlchemy URL, PostgreSQL driver: psycopg)
    database_url: str = "postgresql+psycopg://localhost:5432/claimdesk"

    # Security placeholders (used from the auth phase onwards)
    secret_key: str = "change-me"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # File uploads (relative paths are resolved against the backend directory)
    upload_dir: Path = BASE_DIR / "uploads"

    # Frontend origins allowed by CORS
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
    ]


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
