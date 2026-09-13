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

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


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
