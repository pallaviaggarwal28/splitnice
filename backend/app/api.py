from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.service import user_service, auth_service
from starlette.middleware.cors import CORSMiddleware
from app.service.expense import expense_service
from app.database.db_config import engine
from sqlalchemy.orm import Session
from app.service.pre_start_setup import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    with Session(engine) as session:
        await init_db(session)
        # await load_user_data_cache(session)
        # await load_all_participant_data(session)
    yield
    # await clear_user_data_cache()
    # await clear_participant_data_cache()

prefix_path = "/api"
app = FastAPI(lifespan=lifespan)
app.include_router(auth_service.router, prefix=prefix_path+"/auth", tags = ["Auth"])
app.include_router(expense_service.router, prefix=prefix_path+"/expenses", tags = ["Expenses"])
app.include_router(user_service.router, prefix=prefix_path+"/users", tags = ["Users"])

origins = [
    "*",
    "http://localhost:3000",
    "localhost:3000"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "PUT", "POST", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"]
)

@app.get("/", tags=["root"])
async def read_root() -> dict:
    return {"message": "Welcome to SPLITNICE. :) "}

# app.mount("/", StaticFiles(directory="../../frontend/dist", html=True), name="static")
