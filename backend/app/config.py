"""
Application configuration.

Two kinds of value live here, and the distinction is deliberate:

1. Settings  - operational knobs that legitimately differ between environments
               (grace period length, cleanup schedule). These are read from the
               environment / .env, typed and validated once at import time, so a
               malformed value fails fast at startup instead of silently falling
               back to a default at 02:00 one morning.

2. Constants - data invariants that must never vary, because existing rows in the
               database were written against them. Retiring an account scrubs it to
               RETIRED_EMAIL_DOMAIN; if that value were environment-tunable, changing
               it would orphan every tombstone already written. These stay in code.

Both the profile-status computation and the cleanup job import `settings`, so the
rule that decides when a grace period is over can never disagree with the job that
acts on it.
"""
from typing import Literal
import logging

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

logger = logging.getLogger(__name__)


# --- Constants: data invariants, intentionally NOT configurable ---------------

# Display name shown to counterparties in place of a retired user.
RETIRED_USER_NAME = "Deleted user"

# Domain a retired account's email is scrubbed to. `.invalid` is reserved by
# RFC 6761 and can never receive mail, so the tombstone address is unroutable.
RETIRED_EMAIL_DOMAIN = "deleted.invalid"

# Sentinel stored in the password column of a retired account. It is not a valid
# hash, so verify_password can never succeed against it.
RETIRED_PASSWORD_SENTINEL = "!retired!"


# --- Money tolerances --------------------------------------------------------
#
# Not configurable: these define what "settled" means in the ledger, and balance
# rows already written to the database were pruned according to them. Loosening
# them at runtime would leave stale non-zero rows that the app now considers
# settled; tightening them would resurrect pairs that were already pruned.

# Below this, a pairwise balance is considered settled and the pair is removed
# from the balance sheet entirely.
EPSILON = 0.005

# Below this, an amount does not count towards "owed to me" / "I owe" totals, and
# a user counts as having no outstanding balance.
BALANCE_THRESHOLD = 0.01


class Settings(BaseSettings):
    """Environment-driven settings, loaded and validated once at application start."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Deployment ----------------------------------------------------------

    # Drives production hardening: interactive API docs are served only outside
    # production, so a deployed instance does not publish a complete, browsable
    # map of every endpoint to anonymous callers.
    environment: Literal["development", "production"] = "development"

    # Exact browser origins permitted to make cross-origin, credentialed calls.
    #
    # In the deployed topology the browser only ever talks to the Next.js server,
    # which reaches this API over the internal network, so no cross-origin request
    # is made and this should be left empty in production - CORS middleware is then
    # not installed at all. It exists for development, where the Next dev server on
    # :3000 is a genuinely different origin.
    #
    # Supplied as JSON, e.g. CORS_ALLOW_ORIGINS=["https://splitnice.example.com"]
    cors_allow_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    # Port the API listens on inside its container. Not published to the host in the
    # deployed topology - only the frontend container reaches it, over the internal
    # network - so this rarely needs changing.
    port: int = Field(default=8000, ge=1, le=65535)

    @model_validator(mode="after")
    def _reject_wildcard_origin(self) -> "Settings":
        """A wildcard origin is incompatible with credentialed requests.

        `Access-Control-Allow-Origin: *` may not be combined with
        `Access-Control-Allow-Credentials: true`, so Starlette silently falls back to
        echoing the caller's own Origin header back at it. The result is not "allow
        everything safely" but "allow every origin, with credentials" - i.e. any website
        a logged-in user visits can script authenticated requests against this API. Fail
        at startup rather than ship that.
        """
        if "*" in self.cors_allow_origins:
            raise ValueError(
                "CORS_ALLOW_ORIGINS must not contain '*'. List exact origins instead, "
                "or leave it empty to disable CORS entirely (the correct setting when "
                "the API is reached only from the server-side frontend)."
            )
        return self

    # --- Database ------------------------------------------------------------
    #
    # No defaults for the credentials or database name: a missing value must stop
    # the process at startup, not surface later as a confusing authentication error
    # on the first query. In the deployed topology POSTGRES_HOST is the name of the
    # database container on the internal podman network.

    postgres_user: str = Field(min_length=1)
    postgres_password: str = Field(min_length=1)
    postgres_db: str = Field(min_length=1)
    postgres_host: str = Field(default="localhost", min_length=1)
    postgres_port: int = Field(default=5432, ge=1, le=65535)

    @property
    def database_url(self) -> URL:
        """Connection URL, built once from validated settings.

        Both the application engine and Alembic read this, so the two can never
        disagree about which database they are pointed at.
        """
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    # --- Authentication ------------------------------------------------------

    # Signs every access token. Required and length-checked, because an unset value
    # would leave the process running and apparently healthy while every login
    # attempt failed. A short key weakens HS256 directly, so 32 characters is a
    # floor rather than a style preference; generate with `openssl rand -hex 32`.
    jwt_access_secret_key: str = Field(min_length=32)

    encryption_algorithm: str = "HS256"

    access_token_expire_minutes: int = Field(default=30, ge=1)

    # --- Admin seeding (development only) ------------------------------------
    #
    # Creates a superuser so the API can be exercised locally without registering
    # through the UI first. A deployment must never manufacture an account whose
    # password sits in the environment of a long-running container, so production
    # ignores this outright.

    seed_admin: bool = False
    admin_username: str | None = None
    admin_email: str | None = None
    admin_password: str | None = None

    @model_validator(mode="after")
    def _validate_admin_seeding(self) -> "Settings":
        """Force seeding off in production; require complete credentials elsewhere.

        Note the deliberate asymmetry with the CORS validator above, which raises.
        Ignoring a wildcard origin would leave a live vulnerability running, so
        refusing to start is the safer outcome. Ignoring this flag just means no
        admin is created - the secure result either way - so raising here would
        convert a harmless contradiction into a restart loop that takes the whole
        API down. Warn and carry on instead.
        """
        if not self.seed_admin:
            return self

        if self.environment == "production":
            logger.warning(
                "SEED_ADMIN is enabled but ignored: seeding an admin from environment "
                "variables is a development convenience and never runs in production."
            )
            self.seed_admin = False
            return self

        missing = [
            name
            for name, value in (
                ("ADMIN_USERNAME", self.admin_username),
                ("ADMIN_EMAIL", self.admin_email),
                ("ADMIN_PASSWORD", self.admin_password),
            )
            if not value
        ]
        if missing:
            raise ValueError(
                f"SEED_ADMIN is enabled but {', '.join(missing)} not set. Either supply "
                "the missing values or set SEED_ADMIN=false."
            )
        return self

    # --- Account lifecycle ---------------------------------------------------

    # How long a deactivated account can still be reactivated by its owner.
    grace_period_days: int = Field(default=30, ge=1)

    # --- Cleanup job ---------------------------------------------------------

    cleanup_enabled: bool = True
    cleanup_hour: int = Field(default=2, ge=0, le=23)
    cleanup_minute: int = Field(default=0, ge=0, le=59)

    # Tolerance for a run that fires late, e.g. the machine was asleep at 02:00.
    cleanup_misfire_grace_seconds: int = Field(default=3600, ge=0)

    # Postgres advisory lock id, so that running multiple web workers still results
    # in exactly one instance of the job doing the work.
    cleanup_advisory_lock_key: int = 8412755301


settings = Settings()
