"""SetuHire API entry point.

Run locally:  uvicorn app.main:app --reload
Interactive docs: http://localhost:8000/docs
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.ratelimit import setup_rate_limiting
from app.routers import health, jobs, me, skills, tracking

app = FastAPI(title="SetuHire API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

setup_rate_limiting(app)

app.include_router(health.router)
app.include_router(me.router)
app.include_router(skills.router)
app.include_router(tracking.router)
app.include_router(jobs.router)
