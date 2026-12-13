from datetime import datetime
from uuid import UUID
from fastapi import HTTPException
from app.database.db_config import Group, GroupMember, Notification
from app.model.group import GROUP_ROLE
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, load_only


async def get_group_by_id(group_id: UUID, db: Session, include_archived: bool = False) -> Group | None:
    statement = select(Group).where(Group.id == group_id)
    if not include_archived:
        statement = statement.where(Group.archived_at.is_(None))
    return db.execute(statement).scalar_one_or_none()


async def get_group_labels_by_ids(group_ids: set[UUID], db: Session) -> dict[UUID, tuple[str, bool]]:
    """
    Name and archived state for a batch of groups, archived ones included.

    Historical expenses keep rendering their group name after the group is archived,
    so archiving is deliberately not filtered out here. The archived flag rides along
    because an expense in an archived group is frozen, and the client needs to know
    that to stop offering edit and delete.
    """
    if not group_ids:
        return {}
    statement = (
        select(Group)
        .options(load_only(Group.id, Group.name, Group.archived_at))
        .where(Group.id.in_(group_ids))
    )
    return {
        group.id: (group.name, group.archived_at is not None)
        for group in db.execute(statement).scalars()
    }


async def is_group_archived(group_id: UUID, db: Session) -> bool:
    """True when the group exists and has been archived. Missing groups are not archived."""
    statement = select(Group.archived_at).where(Group.id == group_id)
    archived_at = db.execute(statement).scalar_one_or_none()
    return archived_at is not None


async def get_active_member_ids(group_id: UUID, db: Session) -> set[UUID]:
    statement = select(GroupMember.user_id).where(
        GroupMember.group_id == group_id,
        GroupMember.removed_at.is_(None),
    )
    return set(db.execute(statement).scalars())


async def get_active_members(group_id: UUID, db: Session) -> list[GroupMember]:
    statement = select(GroupMember).where(
        GroupMember.group_id == group_id,
        GroupMember.removed_at.is_(None),
    )
    return list(db.execute(statement).scalars())


async def get_members_for_groups(group_ids: list[UUID], db: Session) -> dict[UUID, list[GroupMember]]:
    """Active membership for several groups at once, to keep group listing at one query."""
    if not group_ids:
        return {}
    statement = select(GroupMember).where(
        GroupMember.group_id.in_(group_ids),
        GroupMember.removed_at.is_(None),
    )
    members_by_group: dict[UUID, list[GroupMember]] = {group_id: [] for group_id in group_ids}
    for member in db.execute(statement).scalars():
        members_by_group[member.group_id].append(member)
    return members_by_group


async def get_member_role(group_id: UUID, user_id: UUID, db: Session) -> str | None:
    """The user's role in the group, or None if they are not currently a member."""
    statement = select(GroupMember.role).where(
        GroupMember.group_id == group_id,
        GroupMember.user_id == user_id,
        GroupMember.removed_at.is_(None),
    )
    return db.execute(statement).scalar_one_or_none()


async def validate_group_membership(group_id: UUID, user_ids: list[UUID], db: Session) -> None:
    """
    Every participant of a group expense must currently be in that group.

    Enforced when the expense is written rather than when it is read: an expense must
    keep rendering after a participant leaves, so past rows are never re-validated.
    """
    group = await get_group_by_id(group_id, db)
    if group is None:
        raise HTTPException(status_code=404, detail="Group not found")

    outsiders = set(user_ids) - await get_active_member_ids(group_id, db)
    if outsiders:
        raise HTTPException(
            status_code=400,
            detail="All participants of a group expense must be members of that group",
        )


async def get_groups_for_user(user_id: UUID, db: Session, include_archived: bool = False) -> list[Group]:
    statement = (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.user_id == user_id, GroupMember.removed_at.is_(None))
        .order_by(Group.created_date.desc())
    )
    if not include_archived:
        statement = statement.where(Group.archived_at.is_(None))
    return list(db.execute(statement).scalars())


async def create_group(
    name: str,
    description: str | None,
    member_ids: list[UUID],
    created_by_id: UUID,
    notifications: list[Notification],
    db: Session,
) -> Group:
    """Create a group and its opening membership atomically."""
    try:
        group = Group(
            name=name,
            description=description,
            created_by_id=created_by_id,
            updated_by_id=created_by_id,
        )
        db.add(group)
        db.flush()

        for notification in notifications:
            notification.group_id = group.id

        # The creator administers the group; everyone else joins as a plain member.
        db.add(GroupMember(group_id=group.id, user_id=created_by_id, role=GROUP_ROLE.ADMIN.value))
        for member_id in member_ids:
            if member_id == created_by_id:
                continue
            db.add(GroupMember(group_id=group.id, user_id=member_id, role=GROUP_ROLE.MEMBER.value))

        db.add_all(notifications)
        db.commit()
        db.refresh(group)
        return group
    except Exception:
        db.rollback()
        raise


async def update_group(
    group: Group,
    name: str,
    description: str | None,
    acting_user_id: UUID,
    db: Session,
) -> Group:
    """Both fields are final values resolved by the caller, so None clears the description."""
    try:
        group.name = name
        group.description = description
        group.updated_by_id = acting_user_id
        db.commit()
        db.refresh(group)
        return group
    except Exception:
        db.rollback()
        raise


async def add_group_members(group_id: UUID, user_ids: list[UUID], notifications: list[Notification],db: Session) -> None:
    """
    Add members, reinstating anyone who had left.

    The unique constraint on (group_id, user_id) turns a re-add into an upsert that
    clears `removed_at`, so membership stays one row per user and the history of who
    was ever in the group remains unambiguous.
    """
    try:
        for user_id in user_ids:
            insert_statement = insert(GroupMember).values(
                group_id=group_id,
                user_id=user_id,
                role=GROUP_ROLE.MEMBER.value,
            )
            db.execute(insert_statement.on_conflict_do_update(
                index_elements=[GroupMember.group_id, GroupMember.user_id],
                set_=dict(removed_at=None),
            ))
        db.add_all(notifications)    
        db.commit()
    except Exception:
        db.rollback()
        raise


async def remove_group_member(group_id: UUID, user_id: UUID, notifications: list[Notification], db: Session) -> None:
    """Soft removal, so expenses recorded while the user was a member still render."""
    try:
        db.execute(
            update(GroupMember)
            .where(
                GroupMember.group_id == group_id,
                GroupMember.user_id == user_id,
                GroupMember.removed_at.is_(None),
            )
            .values(removed_at=datetime.now())
        )
        db.add_all(notifications)
        db.commit()
    except Exception:
        db.rollback()
        raise


async def archive_group(group: Group, acting_user_id: UUID, notifications: list[Notification], db: Session) -> None:
    """
    Soft delete. Expenses keep their group_id and go on showing the group name, so the
    group disappears from the active list without rewriting any history.
    """
    try:
        group.archived_at = datetime.now()
        group.updated_by_id = acting_user_id
        db.add_all(notifications)
        db.commit()
    except Exception:
        db.rollback()
        raise
