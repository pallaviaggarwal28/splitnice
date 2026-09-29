"""
Permanent retirement of accounts whose grace period has elapsed.

Deactivation is reversible for `grace_period_days`; after that the account must be
scrubbed, which is what `retire_user` does. Nothing in the request path can do it -
the owner is by definition not logging in - so it needs a job.

Three concerns are kept apart on purpose:

  * `run_account_cleanup`      - the work, given a session. Takes no view on when it
                                 runs, which is what makes it callable from a test, a
                                 shell, or an admin endpoint later.
  * `run_account_cleanup_once` - one supervised run: its own session, its own advisory
                                 lock, and no exception it does not own.
  * `start_account_cleanup`    - the clock.

The schedule is deliberately not wired into the application by default. See the
commented block in app/api.py.
"""
import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database.db_config import engine
from app.database.user_queries import get_retirement_candidates, retire_user

logger = logging.getLogger(__name__)

RETIREMENT_REASON = "grace_period_elapsed"


@dataclass(frozen=True)
class CleanupResult:
    """What a single run did. Returned rather than logged alone so a caller - a test,
    or an operator running this by hand - can assert on it."""

    candidates: int
    retired: int
    skipped: int
    failed: int
    dry_run: bool


async def run_account_cleanup(db: Session, *, dry_run: bool = False) -> CleanupResult:
    """
    Retire every account whose grace period has elapsed.

    One failure does not abandon the rest of the batch. `retire_user` is atomic per
    account and rolls itself back, so a row that cannot be scrubbed - a lock, a
    constraint, a bug in one user's data - leaves that account untouched and eligible
    again tomorrow, while the others still get processed. Abandoning the run instead
    would let one bad row hold personal data past its deletion date indefinitely.

    Idempotent: `retire_user` refuses an already-retired account, and the candidate
    query excludes them, so a double run is harmless.
    """
    candidates = await get_retirement_candidates(db)

    if dry_run:
        for user in candidates:
            logger.info(
                "[dry run] would retire user %s, deactivated %s (%d day grace period)",
                user.id, user.deleted_at, settings.grace_period_days,
            )
        logger.info("[dry run] account cleanup: %d account(s) eligible, none changed",
                    len(candidates))
        return CleanupResult(len(candidates), 0, 0, 0, dry_run=True)

    retired = skipped = failed = 0
    for user in candidates:
        try:
            if await retire_user(user, db, reason=RETIREMENT_REASON):
                retired += 1
            else:
                # A superuser, or already retired between the query and now.
                skipped += 1
        except Exception:
            failed += 1
            logger.exception("Account cleanup: failed to retire user %s", user.id)

    logger.info(
        "Account cleanup: %d eligible, %d retired, %d skipped, %d failed",
        len(candidates), retired, skipped, failed,
    )
    return CleanupResult(len(candidates), retired, skipped, failed, dry_run=False)


async def run_account_cleanup_once(*, dry_run: bool | None = None) -> CleanupResult | None:
    """
    One run, guarded by a Postgres advisory lock. None means another instance holds it.

    The lock is taken on a connection of its own rather than on the working session's.
    An advisory lock is held by a *connection*, not a transaction, and this job commits
    once per account; a session that returns its connection to the pool between commits
    would leave the lock stranded on a pooled connection that nobody will unlock. A
    dedicated connection, held open across the whole run, has exactly the lifetime the
    lock is supposed to have.

    `pg_try_advisory_lock` rather than `pg_advisory_lock`: a second worker should skip
    the run, not queue up to repeat it an hour later.
    """
    if dry_run is None:
        dry_run = settings.cleanup_dry_run

    key = settings.cleanup_advisory_lock_key

    with engine.connect() as lock_connection:
        acquired = lock_connection.execute(
            text("SELECT pg_try_advisory_lock(:key)"), {"key": key}
        ).scalar()

        if not acquired:
            logger.info("Account cleanup already running elsewhere; skipping this run")
            return None

        try:
            with Session(engine) as db:
                return await run_account_cleanup(db, dry_run=dry_run)
        finally:
            # Explicit: returning the connection to the pool issues ROLLBACK, which
            # does not release a session-level advisory lock.
            lock_connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": key})


def next_run_at(now: datetime) -> datetime:
    """
    The next occurrence of the configured time of day, strictly after `now`.

    Naive local time, matching the rest of the application. A daylight-saving shift can
    therefore make one run 23 or 25 hours after the last; for a nightly cleanup of
    accounts already past a multi-day deadline, that is immaterial.
    """
    scheduled = now.replace(
        hour=settings.cleanup_hour,
        minute=settings.cleanup_minute,
        second=0,
        microsecond=0,
    )
    if scheduled <= now:
        scheduled += timedelta(days=1)
    return scheduled


def _run_in_new_event_loop(dry_run: bool | None) -> CleanupResult | None:
    """Bridge for `asyncio.to_thread`, which needs a plain callable."""
    return asyncio.run(run_account_cleanup_once(dry_run=dry_run))


async def _cleanup_loop() -> None:
    """
    Sleep until the configured time, run, repeat. Cancelled at shutdown.

    The run happens on a worker thread. Every query in this codebase is written with
    synchronous SQLAlchemy behind an `async def`, so awaiting the job directly would
    block the event loop - and with it every in-flight request - for as long as the
    batch takes. A nightly job must never be able to stall the API.
    """
    while True:
        now = datetime.now()
        scheduled = next_run_at(now)
        await asyncio.sleep((scheduled - now).total_seconds())

        # The process may have been suspended, or the host asleep, long enough that
        # this occurrence is no longer the one that was due. Running it then is worse
        # than waiting: it fires at an unexpected hour, possibly during a maintenance
        # window, for work that is not time-critical to the minute.
        lateness = (datetime.now() - scheduled).total_seconds()
        if lateness > settings.cleanup_misfire_grace_seconds:
            logger.warning(
                "Account cleanup missed its %s slot by %.0fs (grace %ds); "
                "waiting for the next one",
                scheduled, lateness, settings.cleanup_misfire_grace_seconds,
            )
            continue

        try:
            await asyncio.to_thread(_run_in_new_event_loop, None)
        except Exception:
            # The loop outlives any single failure; otherwise one bad night silently
            # ends all future cleanup for the lifetime of the process.
            logger.exception("Account cleanup run failed")


def start_account_cleanup() -> asyncio.Task | None:
    """Start the scheduler. Returns None when disabled by configuration."""
    if not settings.cleanup_enabled:
        logger.info("Account cleanup is disabled (CLEANUP_ENABLED=false)")
        return None

    logger.info(
        "Account cleanup scheduled daily at %02d:%02d (dry_run=%s, grace_period=%dd)",
        settings.cleanup_hour, settings.cleanup_minute,
        settings.cleanup_dry_run, settings.grace_period_days,
    )
    return asyncio.create_task(_cleanup_loop(), name="account-cleanup")


async def stop_account_cleanup(task: asyncio.Task | None) -> None:
    """Cancel the scheduler and wait for it to unwind."""
    if task is None:
        return

    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
