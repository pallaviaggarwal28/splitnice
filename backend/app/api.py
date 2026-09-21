from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.service import user_service, auth_service
from starlette.middleware.cors import CORSMiddleware
from app.service.expense import expense_service
from app.database.db_config import engine
from sqlalchemy.orm import Session
from app.database.migration import run_migrations_to_head
from app.service.pre_start_setup import seed_admin_user
from app.config import settings


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Development only. In production, migrations run in a dedicated oneshot unit
    # See the Deployment section of README.md.
    if settings.environment != "production":
        run_migrations_to_head()

    with Session(engine) as session:
        await seed_admin_user(session)
        # await load_user_data_cache(session)
        # await load_all_participant_data(session)
    yield
    # await clear_user_data_cache()
    # await clear_participant_data_cache()

prefix_path = "/api"

# Interactive docs and the OpenAPI schema are development affordances. In production
# they would hand an anonymous caller a complete, machine-readable inventory of every
# route, parameter and model, so they are switched off entirely there.
_docs_enabled = settings.environment != "production"

app = FastAPI(
    lifespan=lifespan,
    docs_url=f"{prefix_path}/docs" if _docs_enabled else None,
    redoc_url=f"{prefix_path}/redoc" if _docs_enabled else None,
    openapi_url=f"{prefix_path}/openapi.json" if _docs_enabled else None,
)
app.include_router(auth_service.router, prefix=prefix_path+"/auth", tags = ["Auth"])
app.include_router(expense_service.router, prefix=prefix_path+"/expenses", tags = ["Expenses"])
app.include_router(user_service.router, prefix=prefix_path+"/users", tags = ["Users"])

# Installed only when explicit origins are configured. In the deployed topology the
# browser never calls this API directly - the Next.js server does, over the internal
# network - so there is no cross-origin request to authorise and the middleware is
# omitted. config.Settings rejects a '*' origin outright; see the validator there for
# why a wildcard plus credentials is a bypass rather than a convenience.
if settings.cors_allow_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allow_origins,
        allow_credentials=True,
        allow_methods=["GET", "PUT", "POST", "DELETE", "OPTIONS", "PATCH"],
        allow_headers=["*"],
    )

@app.get("/", tags=["root"])
async def read_root() -> dict:
    return {"message": "Welcome to SPLITNICE. :) "}

# app.mount("/", StaticFiles(directory="../../frontend/dist", html=True), name="static")
