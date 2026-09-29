'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArchiveBoxIcon } from '@heroicons/react/24/outline';
import ArchiveGroupDialog from '@/app/ui/groups/archive-group-dialog';

/**
 * The group header's Archive control. Admin only, which the page decides; the rules
 * about when archiving is actually allowed belong to the backend and are reported by
 * the dialog.
 */
export default function ArchiveGroupButton({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex h-10 items-center gap-2 rounded-md border border-gray-200 px-3 text-sm font-medium hover:bg-gray-100"
      >
        <ArchiveBoxIcon className="w-4" />
        Archive
      </button>
      <ArchiveGroupDialog
        groupId={groupId}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onArchived={() => {
          setIsOpen(false);
          router.refresh();
        }}
      />
    </>
  );
}
