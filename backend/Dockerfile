# Multi-stage build. Dependencies are resolved in a builder that carries a compiler
# toolchain, then only the resulting site-packages are copied forward, so the runtime
# image ships neither pipenv nor build tooling.

FROM python:3.14.2-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# psycopg and argon2-cffi need a compiler for any dependency without a matching wheel.
RUN apt-get update \
    && apt-get install --no-install-recommends -y build-essential libpq-dev \
    && rm -rf /var/lib/apt/lists/*

RUN pip install pipenv

WORKDIR /backend
COPY Pipfile Pipfile.lock ./

# --deploy aborts if Pipfile.lock is out of step with Pipfile, so an image can never be
# built from dependencies nobody locked. --system installs into the image's own Python
# rather than a virtualenv, there being nothing to isolate it from.
RUN pipenv install --deploy --system


# --- Runtime ------------------------------------------------------------------

FROM python:3.14.2-slim AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# libpq is needed at runtime; the -dev headers and compiler are not.
RUN apt-get update \
    && apt-get install --no-install-recommends -y libpq5 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /usr/local/lib/python3.14/site-packages /usr/local/lib/python3.14/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin

RUN adduser --disabled-password --gecos "" --uid 5678 appuser

WORKDIR /backend

# alembic/ and alembic.ini are required in the image, not just app/: the migration
# container runs `alembic upgrade head` from this same image before the API starts.
COPY --chown=appuser:appuser app ./app
COPY --chown=appuser:appuser alembic ./alembic
COPY --chown=appuser:appuser alembic.ini main.py ./

USER appuser
EXPOSE 8000

# Started directly rather than through main.py so the process is uvicorn itself, and
# signals from systemd reach it without an intermediate parent. Configuration comes
# from the environment; see app/config.py.
CMD ["uvicorn", "app.api:app", "--host", "0.0.0.0", "--port", "8000"]
