import uvicorn

from app.config import settings

if __name__ == "__main__":
    # Autoreload spawns a filesystem-watching supervisor and holds it open for the
    # life of the process, so it is restricted to development. The container image is
    # read-only in practice, leaving nothing to watch.
    development = settings.environment != "production"

    uvicorn.run(
        "app.api:app",
        host="0.0.0.0",
        port=settings.port,
        reload=development,
    )
