'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRightStartOnRectangleIcon, UserMinusIcon, UserPlusIcon } from '@heroicons/react/24/outline';
import { BasicUserDetails, GroupDetails, GroupMemberSummary, GroupRole } from '@/app/lib/definitions';
import { addMembersToGroup, leaveOrRemoveGroupMember } from '@/app/lib/actions/group-actions';
import { ParticipantOption, toParticipantOption } from '@/app/ui/common/participant-option';
import { useParticipantSearch } from '@/app/ui/common/use-participant-search';
import ParticipantMultiSelect from '@/app/ui/common/participant-multi-select';
import { ConfirmationDialog } from '@/app/ui/confirmation-dialog';
import { ErrorActionButton, ErrorActionLink } from '@/app/ui/common/error-action-link';
import ArchiveGroupDialog from '@/app/ui/groups/archive-group-dialog';

interface GroupMembersProps {
  group: GroupDetails;
  currentUserId: string;
  /** Suggestions for the add-members picker; anyone else is reachable by email search. */
  participants: BasicUserDetails[];
}

/**
 * The group's members, and the three things that can change them.
 *
 * Every rule here is the backend's and is re-checked there; this component only
 * decides which buttons are worth offering. A refusal is shown exactly as the backend
 * worded it, because the reason - an outstanding balance, or an admin who has not
 * archived yet - is the only thing that tells the user what to do next.
 */
export default function GroupMembers({ group, currentUserId, participants }: GroupMembersProps) {
  const router = useRouter();
  const isArchived = !!group.archivedAt;

  const [pendingRemoval, setPendingRemoval] = useState<GroupMemberSummary | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removalError, setRemovalError] = useState<string | undefined>();
  const [removalErrorCode, setRemovalErrorCode] = useState<string | undefined>();
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);

  const [isAdding, setIsAdding] = useState(false);
  const [selectedNewMembers, setSelectedNewMembers] = useState<ParticipantOption[]>([]);
  const [isSavingMembers, setIsSavingMembers] = useState(false);
  const [addMembersError, setAddMembersError] = useState<string | undefined>();

  // Both panels are transient and must not outlive the page they were opened on.
  // Moving straight from one group to another keeps this component mounted at the
  // same position in the tree, so React carries its state over and a dialog opened
  // for the previous group stays on screen - now asking about the wrong group, and
  // on confirm acting on it. Keyed to the group rather than to mount alone so the
  // in-place switch is covered too.
  useEffect(() => {
    setPendingRemoval(null);
    setRemovalError(undefined);
    setRemovalErrorCode(undefined);
    setIsRemoving(false);
    setIsArchiveOpen(false);
    setIsAdding(false);
    setSelectedNewMembers([]);
    setAddMembersError(undefined);
    setIsSavingMembers(false);
  }, [group.id]);

  const memberIds = useMemo(
    () => new Set(group.members.map(member => member.user.id)),
    [group.members],
  );

  // Someone already in the group is not a candidate; the backend rejects the whole
  // request if every id listed is already a member.
  const knownOptions = useMemo<ParticipantOption[]>(
    () => participants.filter(user => !memberIds.has(user.id)).map(toParticipantOption),
    [participants, memberIds],
  );

  const { options: candidateOptions, isSearching, filterOptions, reset: resetSearch } =
    useParticipantSearch(knownOptions);

  const selectableOptions = useMemo(
    () => candidateOptions.filter(option => !memberIds.has(option.value)),
    [candidateOptions, memberIds],
  );

  const handleRemove = async () => {
    if (!pendingRemoval) return;

    setIsRemoving(true);
    setRemovalError(undefined);
    setRemovalErrorCode(undefined);
    const { success, error, errorCode } = await leaveOrRemoveGroupMember(group.id, pendingRemoval.user.id);
    setIsRemoving(false);

    if (!success) {
      setRemovalError(error);
      setRemovalErrorCode(errorCode);
      return;
    }

    const wasLeaving = pendingRemoval.user.id === currentUserId;
    setPendingRemoval(null);

    // Having left, the caller is no longer a member and this page would answer 404.
    if (wasLeaving) {
      router.push('/dashboard/groups');
      return;
    }
    router.refresh();
  };

  const handleAddMembers = async () => {
    setIsSavingMembers(true);
    setAddMembersError(undefined);
    const { success, error } = await addMembersToGroup(
      group.id,
      selectedNewMembers.map(member => member.value),
    );
    setIsSavingMembers(false);

    if (!success) {
      setAddMembersError(error);
      return;
    }

    setSelectedNewMembers([]);
    setIsAdding(false);
    resetSearch();
    router.refresh();
  };

  const closeAddMembers = () => {
    setIsAdding(false);
    setSelectedNewMembers([]);
    setAddMembersError(undefined);
  };

  // A refusal belongs to the attempt that produced it, so both the message and the
  // code behind it are cleared whenever the dialog opens or closes. Shared by the
  // leave and remove buttons, which differ only in which member they target.
  const openRemovalDialog = (member: GroupMemberSummary) => {
    setRemovalError(undefined);
    setRemovalErrorCode(undefined);
    setPendingRemoval(member);
  };

  const closeRemovalDialog = () => {
    setRemovalError(undefined);
    setRemovalErrorCode(undefined);
    setPendingRemoval(null);
  };

  const removalTarget = pendingRemoval?.user.id === currentUserId ? 'self' : 'other';

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-900">
          Members <span className="font-normal text-gray-400">({group.members.length})</span>
        </h2>
        {group.isAdmin && !isArchived ? (
          <button
            onClick={() => (isAdding ? closeAddMembers() : setIsAdding(true))}
            className="flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium hover:bg-gray-100"
          >
            <UserPlusIcon className="w-4" />
            {isAdding ? 'Cancel' : 'Add members'}
          </button>
        ) : null}
      </div>

      {isAdding ? (
        <div className="mt-4 rounded-md bg-gray-50 p-4">
          <ParticipantMultiSelect
            id="new-members"
            label="Add members"
            placeholder="Select people to add"
            options={selectableOptions}
            value={selectedNewMembers}
            onChange={setSelectedNewMembers}
            filterOptions={filterOptions}
            isSearching={isSearching}
            error={addMembersError ? [addMembersError] : undefined}
          />
          <div className="flex justify-end">
            <button
              onClick={handleAddMembers}
              disabled={isSavingMembers || selectedNewMembers.length === 0}
              className="rounded-md bg-blue-500 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-400 disabled:bg-gray-300"
            >
              {isSavingMembers ? 'Adding...' : 'Add to group'}
            </button>
          </div>
        </div>
      ) : null}

      <ul className="mt-4 divide-y divide-gray-100">
        {group.members.map((member) => {
          const isSelf = member.user.id === currentUserId;
          // An admin may remove anyone else; anyone may leave. Both are still subject
          // to the settled-up check, which only the backend can make.
          const canRemove = !isSelf && group.isAdmin;

          return (
            <li key={member.user.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">
                  {member.user.name}
                  {isSelf ? <span className="ml-1 text-xs text-gray-400">(you)</span> : null}
                </p>
                <p className="truncate text-xs text-gray-500">
                  {member.user.isRetired ? 'Account closed' : member.user.email}
                </p>
              </div>
              <div className="flex flex-shrink-0 items-center gap-2">
                {member.role === GroupRole.ADMIN ? (
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-blue-700">
                    Admin
                  </span>
                ) : null}
                {isSelf ? (
                  <button
                    onClick={() => openRemovalDialog(member)}
                    className="rounded-md border border-gray-200 p-1.5 hover:bg-gray-100"
                  >
                    <span className="sr-only">Leave group</span>
                    <ArrowRightStartOnRectangleIcon className="w-4" />
                  </button>
                ) : null}
                {canRemove ? (
                  <button
                    onClick={() => openRemovalDialog(member)}
                    className="rounded-md border border-gray-200 p-1.5 hover:bg-gray-100"
                  >
                    <span className="sr-only">Remove {member.user.name}</span>
                    <UserMinusIcon className="w-4" />
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmationDialog
        isOpen={!!pendingRemoval}
        title={removalTarget === 'self' ? 'Leave this group?' : `Remove ${pendingRemoval?.user.name}?`}
        description={
          removalTarget === 'self'
            ? 'You will stop seeing this group. Expenses you were part of stay on record, and any balance you have is unaffected.'
            : 'They will stop seeing this group. Expenses they were part of stay on record, and any balance they have is unaffected.'
        }
        confirmLabel={removalTarget === 'self' ? 'Leave' : 'Remove'}
        isDangerous
        isLoading={isRemoving}
        error={removalError}
        errorAction={
          // The two refusals have different ways out, so the button has to match the
          // one actually being reported. Telling a departing admin to "archive the
          // group first" and then offering only a link to the balances page leaves
          // them to find the Archive button themselves.
          removalErrorCode === 'ARCHIVE_GROUP_FIRST' ? (
            <ErrorActionButton
              onClick={() => {
                closeRemovalDialog();
                setIsArchiveOpen(true);
              }}
            >
              Archive this group
            </ErrorActionButton>
          ) : (
            <ErrorActionLink href="/dashboard">
              View balances and settle up
            </ErrorActionLink>
          )
        }
        onConfirm={handleRemove}
        onCancel={closeRemovalDialog}
      />

      {/*
        Archiving is offered from here only as the way past that refusal. The group
        header has its own Archive button; both drive the same dialog so the
        confirmation and the backend's own refusals stay identical.

        Not chained back into leaving afterwards: archiving is a separate irreversible
        act that visibly changes the page, and reopening a second destructive
        confirmation on top of it would be handed to the user rather than chosen. The
        Leave button is still there once they have read what happened.
      */}
      <ArchiveGroupDialog
        groupId={group.id}
        isOpen={isArchiveOpen}
        onClose={() => setIsArchiveOpen(false)}
        onArchived={() => {
          setIsArchiveOpen(false);
          router.refresh();
        }}
      />
    </section>
  );
}
