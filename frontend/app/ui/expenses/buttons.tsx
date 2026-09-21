'use client';

import { PencilIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import { deleteExpense } from '@/app/lib/actions';
import { useState } from 'react';
import { ConfirmationDialog } from '@/app/ui/confirmation-dialog';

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

export function DeleteExpense({ id, size = 'md', variant = 'latest' }: { id: string; size?: 'sm' | 'md'; variant?: 'latest' | 'full' }) {
  const [showConfirm, setShowConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const sizeClasses = size === 'sm' ? 'p-1.5' : 'p-2';
  const iconSize = size === 'sm' ? 'w-4' : 'w-5';

  const handleDelete = async () => {
    setIsDeleting(true);
    await deleteExpense(id, variant === 'full' ? 'full' : undefined);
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
        onCancel={() => setShowConfirm(false)}
        isLoading={isDeleting}
      />
    </>
  );
}
