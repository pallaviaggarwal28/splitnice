"""
Audit log database operations for tracking user actions.

Keyed on user id rather than email
"""

from sqlalchemy.orm import Session
from sqlalchemy import select, delete
from datetime import datetime
from app.database.db_config import AuditLog
from app.model.audit import AuditAction, AuditLogResponse, RecentActionHistory
import logging
import uuid

logger = logging.getLogger(__name__)

async def log_user_action(
    db: Session,
    user_id: uuid.UUID,
    action: AuditAction,
    details: dict | None = None
) -> AuditLog:
    """
    Log a user action to the audit trail.

    Timestamps are stored naive, in server-local time, and labelled at the UI edge.

    Args:
        db: Database session
        user_id: Id of the user performing the action
        action: The action being performed (from AuditAction enum)
        details: Optional additional details, e.g. reason or changed value

    Returns:
        The created AuditLog record
    """
    try:
        audit_entry = AuditLog(
            user_id=user_id,
            action=action.value,
            details=details,
            timestamp=datetime.now()
        )
        db.add(audit_entry)
        db.commit()
        db.refresh(audit_entry)
        logger.info("Logged action '%s' for user %s", action.value, user_id)
        return audit_entry
    except Exception:
        db.rollback()
        logger.exception("Failed to log action for user %s", user_id)
        raise


async def get_user_action_history(
    db: Session,
    user_id: uuid.UUID,
    limit: int | None = None
) -> list[AuditLogResponse]:
    """
    Get action history for a user, most recent first.

    Args:
        db: Database session
        user_id: Id of the user
        limit: Maximum number of actions to return; None returns the full trail
    """
    try:
        query = (
            select(AuditLog)
            .where(AuditLog.user_id == user_id)
            .order_by(AuditLog.timestamp.desc())
        )

        if limit is not None:
            query = query.limit(limit)

        return [
            AuditLogResponse(
                id=str(action.id),
                user_id=str(action.user_id),
                action=AuditAction(action.action),
                details=action.details,
                timestamp=action.timestamp
            )
            for action in db.scalars(query).all()
        ]
    except Exception:
        logger.exception("Failed to retrieve action history for user %s", user_id)
        return []


async def get_recent_action_summary(
    db: Session,
    user_id: uuid.UUID,
    limit: int = 5
) -> RecentActionHistory:
    """
    Summary of recent activity for the profile page: the latest occurrence of a few
    notable actions, plus the last `limit` events.

    The "last X" lookups scan the whole trail rather than only the recent window, so a
    burst of recent activity cannot hide an older password reset.
    """
    try:
        recent_actions = await get_user_action_history(db, user_id, limit=limit)
        full_history = await get_user_action_history(db, user_id)

        def latest(action: AuditAction) -> datetime | None:
            # full_history is newest first, so the first match is the most recent.
            return next((entry.timestamp for entry in full_history if entry.action == action), None)

        return RecentActionHistory(
            user_id=str(user_id),
            last_login=latest(AuditAction.LOGIN),
            last_password_reset=latest(AuditAction.PASSWORD_RESET),
            last_deactivate=latest(AuditAction.DEACTIVATE_PROFILE),
            last_reactivate=latest(AuditAction.REACTIVATE_PROFILE),
            recent_actions=recent_actions
        )
    except Exception:
        logger.exception("Failed to get action summary for user %s", user_id)
        return RecentActionHistory(user_id=str(user_id), recent_actions=[])


async def delete_user_audit_logs(db: Session, user_id: uuid.UUID) -> None:
    """
    Delete a user's entire audit trail.

    Normally unnecessary: retire_user() erases the trail as part of retiring an account,
    and the audit_log FK is ON DELETE CASCADE for any hard delete.
    """
    try:
        db.execute(delete(AuditLog).where(AuditLog.user_id == user_id))
        db.commit()
        logger.info("Deleted audit logs for user %s", user_id)
    except Exception:
        db.rollback()
        logger.exception("Failed to delete audit logs for user %s", user_id)
        raise
