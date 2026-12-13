"""
Group endpoints.

A group is a named context for shared expenses - a household, a trip, a flat. It
scopes which expenses are listed together; it does not scope balances. What one
person owes another stays a single number across every group and one-off expense
between them, so settling up clears the debt rather than one group's share of it.

That is why leaving is gated on the *pair* balances with the people being left behind
rather than on some per-group total: there is no such total to settle.
"""
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from app.database.group_queries import (
    add_group_members,
    archive_group,
    create_group,
    get_active_members,
    get_group_by_id,
    get_groups_for_user,
    get_member_role,
    get_members_for_groups,
    remove_group_member,
    update_group,
)
from app.database.expense_queries import get_group_expense_participant_ids
from app.database.user_queries import get_users_by_ids
from app.database.db_config import Group, GroupMember
from app.deps import CurrentUser, SessionDep
from app.model.group import (
    AddGroupMembersRequest,
    CreateGroupRequest,
    GroupMemberSummary,
    GroupResponse,
    GroupSummary,
    GROUP_ROLE,
    UpdateGroupRequest,
)
from app.service.expense.expense_calculation import (
    format_outstanding,
    get_outstanding_balance_with,
    get_unsettled_members,
)
from app.service.expense.expense_validation import validate_users_exist_in_system
from app.util.user_display import to_participant_summary
from app.database.notification_queries import build_notifications
from app.model.notification import NOTIFICATION_KIND

router = APIRouter()

# An active group is a shared context, so it always needs at least two people in it.
# Archived groups are exempt: they are being wound down and may empty out completely.
MINIMUM_GROUP_MEMBERS = 2


async def _to_group_response(
    group: Group,
    members: list[GroupMember],
    caller_id: UUID,
    db: SessionDep
) -> GroupResponse:
    users_by_id = await get_users_by_ids({member.user_id for member in members}, db)
    caller_role = next((member.role for member in members if member.user_id == caller_id), None)
    return GroupResponse(
        id=group.id,
        name=group.name,
        description=group.description,
        created_by_id=group.created_by_id,
        created_date=group.created_date,
        archived_at=group.archived_at,
        members=[
            GroupMemberSummary(
                user=to_participant_summary(users_by_id[member.user_id]),
                role=GROUP_ROLE(member.role),
                joined_at=member.joined_at,
            )
            for member in members
            if member.user_id in users_by_id
        ],
        is_admin=caller_role == GROUP_ROLE.ADMIN.value,
    )


async def _get_group_for_member(group_id: UUID, caller_id: UUID, db: SessionDep) -> tuple[Group, str]:
    """
    Load a group the caller is currently in, together with their role.

    A non-member gets the same 404 as a non-existent group, so group ids cannot be
    probed for existence.
    """
    group = await get_group_by_id(group_id, db, include_archived=True)
    role = await get_member_role(group_id, caller_id, db) if group else None
    if group is None or role is None:
        raise HTTPException(status_code=404, detail="Group not found")
    return group, role


async def _get_active_group_as_admin(group_id: UUID, caller_id: UUID, db: SessionDep) -> Group:
    group, role = await _get_group_for_member(group_id, caller_id, db)
    if role != GROUP_ROLE.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only a group admin can perform this action")
    if group.archived_at is not None:
        raise HTTPException(status_code=400, detail="This group is archived and can no longer be modified")
    return group


@router.post("/", response_model=GroupResponse, status_code=201)
async def create_new_group(
    group_request: CreateGroupRequest,
    db: SessionDep,
    current_user: CurrentUser
) -> GroupResponse:
    """Create a group. The caller becomes its admin and is a member implicitly."""
    member_ids = [member_id for member_id in set(group_request.member_ids) if member_id != current_user.id]
    if not member_ids:
        raise HTTPException(status_code=400, detail="A group needs at least one other member besides you")

    await validate_users_exist_in_system(member_ids, db)
    notifications = build_notifications(
        recipient_ids=set(member_ids),
        actor_id=current_user.id,
        kind=NOTIFICATION_KIND.GROUP_MEMBER_ADDED,
        db=db,
        subject=group_request.name
    )

    group = await create_group(
        name=group_request.name,
        description=group_request.description,
        member_ids=member_ids,
        created_by_id=current_user.id,
        notifications=notifications,
        db=db,
    )
    return await _to_group_response(group, await get_active_members(group.id, db), current_user.id, db)


@router.get("/", response_model=list[GroupSummary])
async def list_my_groups(
    db: SessionDep,
    current_user: CurrentUser,
    include_archived: bool = Query(default=False)
) -> list[GroupSummary]:
    """Groups the caller is currently a member of."""
    groups = await get_groups_for_user(current_user.id, db, include_archived=include_archived)
    members_by_group = await get_members_for_groups([group.id for group in groups], db)
    return [
        GroupSummary(
            id=group.id,
            name=group.name,
            description=group.description,
            member_count=len(members_by_group.get(group.id, [])),
            archived_at=group.archived_at,
            created_date=group.created_date,
        )
        for group in groups
    ]


@router.get("/{group_id}", response_model=GroupResponse)
async def get_group(group_id: UUID, db: SessionDep, current_user: CurrentUser) -> GroupResponse:
    group, _ = await _get_group_for_member(group_id, current_user.id, db)
    return await _to_group_response(group, await get_active_members(group_id, db), current_user.id, db)


@router.put("/{group_id}", response_model=GroupResponse)
async def edit_group(
    group_id: UUID,
    group_request: UpdateGroupRequest,
    db: SessionDep,
    current_user: CurrentUser
) -> GroupResponse:
    active_group = await _get_active_group_as_admin(group_id, current_user.id, db)
    group = await update_group(
        group=active_group,
        name=group_request.name,
        description=group_request.description,
        acting_user_id=current_user.id,
        db=db,
    )
    return await _to_group_response(group, await get_active_members(group_id, db), current_user.id, db)


@router.post("/{group_id}/members", response_model=GroupResponse)
async def add_members(
    group_id: UUID,
    members_request: AddGroupMembersRequest,
    db: SessionDep,
    current_user: CurrentUser
) -> GroupResponse:
    """Add members. Anyone who previously left is reinstated rather than duplicated."""
    group = await _get_active_group_as_admin(group_id, current_user.id, db)

    existing_member_ids = {member.user_id for member in await get_active_members(group_id, db)}
    new_member_ids = [
        member_id for member_id in set(members_request.member_ids)
        if member_id not in existing_member_ids
    ]
    if not new_member_ids:
        raise HTTPException(status_code=400, detail="Everyone listed is already in this group")

    await validate_users_exist_in_system(new_member_ids, db)
    notifications = build_notifications(
        recipient_ids=set(new_member_ids),
        actor_id=current_user.id,
        kind=NOTIFICATION_KIND.GROUP_MEMBER_ADDED,
        db=db,
        group_id=group_id,
        subject=group.name
    )
    await add_group_members(group_id, new_member_ids, notifications, db)

    return await _to_group_response(group, await get_active_members(group_id, db), current_user.id, db)


@router.delete("/{group_id}/members/{user_id}", response_model=GroupResponse)
async def remove_member(
    group_id: UUID,
    user_id: UUID,
    db: SessionDep,
    current_user: CurrentUser
) -> GroupResponse:
    """
    Leave a group, or - as an admin - remove someone from it.

    Nobody leaves owing the people they are leaving behind: the departing member must
    be settled with every other current member first. Balances are global, so this
    checks the actual pair balances rather than a per-group share, and leaving never
    clears or alters a debt.

    An admin is held to more than that. Because they are the only one who can wind the
    group up, they must archive it first, which in turn requires the whole group to be
    mutually settled. Removal is soft either way, so expenses recorded while the
    member was in the group keep rendering.
    """
    group, caller_role = await _get_group_for_member(group_id, current_user.id, db)

    is_leaving = user_id == current_user.id
    if not is_leaving and caller_role != GROUP_ROLE.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only a group admin can remove other members")

    members = await get_active_members(group_id, db)
    target = next((member for member in members if member.user_id == user_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="That person is not a member of this group")

    # An admin leaving takes the group's only manager with them, so the group has to be
    # wound up first. Archiving already required everyone to be settled.
    if is_leaving and target.role == GROUP_ROLE.ADMIN.value and group.archived_at is None:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "ARCHIVE_GROUP_FIRST",
                "message": "Archive the group before leaving it, so it is not left without an admin.",
            }
        )

    # An active group stays a shared context; an archived one is allowed to empty out.
    if group.archived_at is None and len(members) <= MINIMUM_GROUP_MEMBERS:
        raise HTTPException(
            status_code=400,
            detail="A group needs at least two members. Archive the group instead."
        )

    # Scoped to this group's own ledger, for the same reason as archiving: being a
    # member creates no debt, only an expense does. Someone who never shared an
    # expense here owes the group nothing and is free to go, whatever they may owe a
    # member from elsewhere - leaving hides nothing either way, since balances are
    # global and stay on both parties' Balance Details regardless of membership.
    group_participant_ids = await get_group_expense_participant_ids(group_id, db)
    counterparty_ids = (
        {member.user_id for member in members if member.user_id != user_id}
        & group_participant_ids
        if user_id in group_participant_ids
        else set()
    )
    outstanding = (
        await get_outstanding_balance_with(user_id, counterparty_ids, db)
        if counterparty_ids
        else {}
    )
    if outstanding:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "PENDING_BALANCE",
                "message": (
                    f"{'You have' if is_leaving else 'This member has'} an outstanding balance of "
                    f"{format_outstanding(outstanding)} with members of this group. Settle up first."
                ),
            }
        )
    notifications = build_notifications(
        recipient_ids={user_id}, 
        actor_id=current_user.id, 
        kind=NOTIFICATION_KIND.GROUP_MEMBER_REMOVED, 
        db=db,
        group_id=group_id, 
        subject=group.name
    )
    await remove_group_member(group_id, user_id, notifications, db)
    return await _to_group_response(group, await get_active_members(group_id, db), current_user.id, db)


@router.delete("/{group_id}", status_code=204)
async def archive_existing_group(group_id: UUID, db: SessionDep, current_user: CurrentUser) -> None:
    """
    Archive a group. Admin only, and only once its own ledger is mutually settled.

    Archiving is soft: the group's expenses keep their group and go on rendering its
    name. Requiring settlement first is what makes it safe for the admin to then
    leave - nobody is left behind with an open debt and no one to manage the group.

    The check covers the people this group's expenses actually involve, not every
    member. Membership creates no debt; only an expense does. Checking all members
    would block a group that has never recorded an expense because two of them happen
    to owe each other from somewhere else entirely - a debt this group did not create
    and that archiving it cannot affect. A group with no expenses is therefore always
    archivable.

    For people the group *has* involved, the global balance is used, which is
    deliberately conservative. Balances are net figures held per pair and settlements
    are not attributed to a group, so the portion of a debt this group is responsible
    for cannot be recovered after the fact. Where the two are mixed, this errs towards
    asking for settlement rather than winding up a group whose debts are still open.
    """
    group = await _get_active_group_as_admin(group_id, current_user.id, db)

    member_ids = {member.user_id for member in await get_active_members(group_id, db)}
    # Former members are excluded by the intersection: someone who took part in an
    # expense and has since left is already settled, since that is what leaving requires.
    involved_ids = member_ids & await get_group_expense_participant_ids(group_id, db)
    unsettled = await get_unsettled_members(involved_ids, db) if involved_ids else set()
    if unsettled:
        users_by_id = await get_users_by_ids(unsettled, db)
        names = sorted(to_participant_summary(user).name for user in users_by_id.values())
        raise HTTPException(
            status_code=400,
            detail={
                "code": "PENDING_BALANCE",
                "message": (
                    "This group still has unsettled balances between "
                    f"{', '.join(names)}. Everyone who shared an expense here must "
                    "settle up before it can be archived."
                ),
            }
        )
    notifications = build_notifications(
        recipient_ids=member_ids, 
        actor_id=current_user.id, 
        kind=NOTIFICATION_KIND.GROUP_ARCHIVED, 
        db=db,
        group_id=group_id, 
        subject=group.name
    )
    await archive_group(group, current_user.id, notifications, db)
