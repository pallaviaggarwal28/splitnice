'use client';

import { PencilIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import { deleteExpense, getSettlementImpact } from '@/app/lib/actions/expense-actions';
import { useEffect, useState } from 'react';
import { ConfirmationDialog } from '@/app/ui/confirmation-dialog';
import { useActionNotification } from '@/app/ui/notifications/action-notification';
import { ActionNotificationCategory, SettlementImpact } from '@/app/lib/definitions';
import SettlementImpactWarning from '@/app/ui/expenses/settlement-impact-warning';

export function CreateExpense() {
  return (
    <Link
      href="/dashboard/expenses/create"
      className="flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      <span className="hidden md:block">Create Expense</span>{' '}
      <PlusIcon className="h-5 md:ml-4" />
    </Link>
  );
}

export function UpdateExpense({ id, size = 'md' }: { id: string; size?: 'sm' | 'md' }) {
  const sizeClasses = size === 'sm' ? 'p-1.5' : 'p-2';
  const iconSize = size === 'sm' ? 'w-4' : 'w-5';
  return (
    <Link
      href={`/dashboard/expenses/${id}/edit`}
      className={`rounded-md border ${sizeClasses} hover:bg-gray-100`}
    >
      <span className="sr-only">Edit</span>
      <PencilIcon className={iconSize} />
    </Link>
  );
}

export function DeleteExpense({
  id,
  description,
  size = 'md',
}: {
  id: string;
  description: string;
  size?: 'sm' | 'md';
}) {
  const [showConfirm, setShowConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [impact, setImpact] = useState<SettlementImpact | null>(null);
  const { showActionNotification: showNotification } = useActionNotification();
  const sizeClasses = size === 'sm' ? 'p-1.5' : 'p-2';
  const iconSize = size === 'sm' ? 'w-4' : 'w-5';

  // Loaded when the dialog opens rather than with the table: one request per
  // deletion the user is actually considering, instead of one per row on every
  // render, and the answer is current at the moment the decision is made.
  useEffect(() => {
    if (!showConfirm) return;

    let active = true;
    getSettlementImpact(id).then((result) => {
      // Stored only when there is something to say, so `impact` means "there is a
      // warning" throughout the rest of this component - the dialog widens for it,
      // and an expense nobody has settled against leaves the dialog untouched.
      if (active) setImpact(result?.entries.length ? result : null);
    });

    // The dialog can be closed before the lookup returns. Without this the late
    // response would populate a dialog that is no longer open, and the warning would
    // appear on the next expense the user tried to delete.
    return () => {
      active = false;
    };
  }, [showConfirm, id]);

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(undefined);
    const result = await deleteExpense(id);
    setIsDeleting(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    // The row vanishes from the table the moment the revalidated page renders, with
    // nothing to say which row it was or that anything was asked of the server at
    // all. Naming the expense turns that silent disappearance into a confirmation.
    setShowConfirm(false);
    setImpact(null);
    showNotification(ActionNotificationCategory.EXPENSE_DELETED, {
      message: `Expense "${description}" deleted.`,
    });
  };

  // The dialog hides Confirm while an error is showing, so a stale error would make
  // the next attempt unconfirmable. Clearing on close is required, not tidiness.
  const closeDialog = () => {
    setShowConfirm(false);
    setError(undefined);
    setImpact(null);
  };

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        className={`rounded-md border ${sizeClasses} hover:bg-gray-100`}
      >
        <span className="sr-only">Delete</span>
        <TrashIcon className={iconSize} />
      </button>
      <ConfirmationDialog
        isOpen={showConfirm}
        title="Delete Expense?"
        description="This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        isDangerous
        onConfirm={handleDelete}
        onCancel={closeDialog}
        isLoading={isDeleting}
        error={error}
        notice={
          impact ? (
            <SettlementImpactWarning impact={impact} action="delete" className="mb-6" />
          ) : null
        }
      />
    </>
  );
}
