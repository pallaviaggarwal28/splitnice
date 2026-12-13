from uuid import UUID

from fastapi import APIRouter, Response

from app.database.user_queries import get_users_by_ids
from app.database.notification_queries import get_notifications_for_user, mark_notifications_read
from app.deps import CurrentUser, SessionDep
from app.model.notification import NOTIFICATION_KIND, MarkNotificationsReadRequest, NotificationListResponse, NotificationResponse
from app.util.user_display import resolve_participants
from app.model.currency import coerce_currency

router = APIRouter()

@router.get("/", response_model=NotificationListResponse)
async def get_notifications_for_curent_user(current_user: CurrentUser, db: SessionDep):
    db_items = await get_notifications_for_user(current_user.id, db)
    if not db_items:
        return NotificationListResponse(
            user_notifications=[],
            unread_count=0
        )
    notificationsResponse = []
    all_actor_ids = [item.actor_id for item in db_items]
    all_actors_participant_summary = await resolve_participants(all_actor_ids, db)
    actor_ids_with_participant_summary = {
        summary.id: summary for summary in all_actors_participant_summary
    }
    
    for item in db_items:
        response = NotificationResponse(
            id=item.id,
            kind=NOTIFICATION_KIND(item.kind),
            actor=actor_ids_with_participant_summary.get(item.actor_id),
            expense_id=item.expense_id,
            group_id=item.group_id,
            subject=item.subject,
            amount=item.amount,
            currency=coerce_currency(item.currency) if item.currency is not None else None,
            is_read=item.read_at is not None,
            created_date=item.created_date
        )
        notificationsResponse.append(response)
    unread_count = sum(1 for item in notificationsResponse if item.is_read is False)
    return NotificationListResponse(
        user_notifications=notificationsResponse,
        unread_count=unread_count
    )

@router.post("/mark-as-read", status_code=204)
async def mark_notifications_as_read(current_user: CurrentUser, request: MarkNotificationsReadRequest, db: SessionDep):
    for id in request.ids:
        if not isinstance(id, UUID):
            request.ids[request.ids.index(id)] = UUID(id)
    await mark_notifications_read(current_user.id, request.ids, db)
    return Response(status_code=204)
