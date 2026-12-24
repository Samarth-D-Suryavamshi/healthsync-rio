from pathlib import Path
from pydantic_settings import BaseSettings


BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent


class Settings(BaseSettings):
    APP_NAME: str = "HealthSync Clinical Decision Support"
    APP_VERSION: str = "2.0-tabular-resmlp"
    API_V1_PREFIX: str = "/api/v1"

    # PostgreSQL default; overridable via DATABASE_URL env var
    DATABASE_URL: str = "postgresql+psycopg2://healthsync:healthsync@localhost:5432/healthsync"

    # Artifacts directory
    ARTIFACTS_DIR: str = str(BASE_DIR / "artifacts")

    # Single-user authentication settings
    AUTH_USERNAME: str = "clinician"
    AUTH_PASSWORD: str = "HealthSync#2026"
    SECRET_KEY: str = "healthsync-mvp1-local-signing-key-change-in-prod"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    # CORS origins
    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:8000,http://127.0.0.1:5173,http://127.0.0.1:8000"

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
