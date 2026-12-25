from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api.v1.router import router as api_v1_router
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.services.ml_engine import ml_engine
from app.services.seed import seed_initial_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    # Safe idempotent column additions for existing Postgres/SQLite volumes
    with engine.begin() as conn:
        for stmt in [
            "ALTER TABLE assessments ADD COLUMN follow_up_window VARCHAR(64)",
            "ALTER TABLE assessments ADD COLUMN care_plan_json TEXT",
        ]:
            try:
                conn.execute(text(stmt))
            except Exception:
                pass
    ml_engine.load_artifacts()
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

# Serve built Vite+React frontend if present
frontend_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="frontend")
