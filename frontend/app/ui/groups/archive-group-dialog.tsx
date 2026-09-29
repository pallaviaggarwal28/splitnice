'use client';

import { useEffect, useState } from 'react';
import { archiveExistingGroup } from '@/app/lib/actions/group-actions';
import { ConfirmationDialog } from '@/app/ui/confirmation-dialog';
import { ErrorActionLink } from '@/app/ui/common/error-action-link';

/**
 * Confirms winding a group up, and performs it.
 *
 * Controlled rather than self-contained because archiving is reachable two ways: the
 * Archive button in the group header, and the refusal a departing admin gets, which
 * tells them to archive first. Both need the same confirmation and the same handling
 * of the backend's refusal, so the dialog lives here once and the callers only decide
 * when it is open.
 *
 * The backend refuses until the group's own ledger is mutually settled, naming who is
 * outstanding. That wording is shown as-is, next to a link to the balances page, since
 * settling up there is the only way past it.
 */
export default function ArchiveGroupDialog({
  groupId,
  isOpen,
  onClose,
  onArchived,
}: {
  groupId: string;
  isOpen: boolean;
  onClose: () => void;
  /** Called after a successful archive, with the dialog already closed. */
  onArchived: () => void;
}) {
  const [isArchiving, setIsArchiving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // A refusal belongs to the attempt that caused it. Reopening the dialog - or opening
  // it for a different group - must not start out showing the previous one.
  useEffect(() => {
    if (isOpen) {
      setError(undefined);
      setIsArchiving(false);
    }
  }, [isOpen, groupId]);

  const handleArchive = async () => {
    setIsArchiving(true);
    setError(undefined);
    const result = await archiveExistingGroup(groupId);
    setIsArchiving(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    onArchived();
  };

  return (
    <ConfirmationDialog
      isOpen={isOpen}
      title="Archive this group?"
      description="The group becomes read-only. Its expenses stay on record and balances are unaffected. This cannot be undone."
      confirmLabel="Archive"
      isDangerous
      isLoading={isArchiving}
      error={error}
      errorAction={
        <ErrorActionLink href="/dashboard">
          View balances and settle up
        </ErrorActionLink>
      }
      onConfirm={handleArchive}
      onCancel={onClose}
    />
  );
}
