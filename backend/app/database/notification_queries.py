from sqlalchemy.orm import Session
from uuid import UUID
from sqlalchemy import update
from datetime import datetime
from sqlalchemy import select, delete
from app.model.notification import MAX_READ_NOTIFICATIONS, NOTIFICATION_KIND
from app.database.db_config import Notification, User

def build_notifications(
        recipient_ids: list[UUID], actor_id: UUID, kind: NOTIFICATION_KIND, db: Session, *,
    amount=None, currency=None, expense_id=None, group_id=None, subject=None
) -> list[Notification]:
    candidates = set(recipient_ids) - {actor_id};
    if len(candidates) == 0:
        return [];

    active_candidates = db.scalars(select(User.id).where(User.id.in_(candidates), User.retired_at.is_(None))).all()
    
    notifications = []
    for recipient_id in active_candidates:
        notification = Notification(
            recipient_id=recipient_id,
            actor_id=actor_id,
            kind=kind.value,
            amount=amount,
            currency=currency,
            expense_id=expense_id,
            group_id=group_id,
            subject=subject
        )
        notifications.append(notification)
    return notifications
    

async def get_notifications_for_user(user_id: UUID, db: Session):
    db_items = db.scalars(
        select(Notification)
        .where(Notification.recipient_id == user_id)
        .order_by(Notification.created_date.desc(), Notification.id.desc())
     ).all();
    return db_items

async def mark_notifications_read(user_id: UUID, ids: list[UUID], db: Session):
    db.execute(update(Notification).where(
        Notification.recipient_id == user_id,
        Notification.id.in_(ids),
        Notification.read_at.is_(None),
    ).values(read_at=datetime.now()));

    newest_read = (select(Notification.id)
    .where(Notification.recipient_id == user_id, Notification.read_at.is_not(None))
    .order_by(Notification.created_date.desc(), Notification.id.desc())
    .limit(MAX_READ_NOTIFICATIONS))

    db.execute(delete(Notification).where(
        Notification.recipient_id == user_id,
        Notification.read_at.is_not(None),
        Notification.id.not_in(newest_read),
    ));
    db.commit();
