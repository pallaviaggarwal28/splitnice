'use client';

import { use, useMemo } from 'react';
import { UserIcon } from '@heroicons/react/24/outline';
import SelectFilter from '@/app/ui/common/select-filter';
import { BasicUserDetails } from '@/app/lib/definitions';
import { ApiResponse } from '@/app/lib/errors';

/**
 * Restricts the expense list to the ones shared with a particular person.
 *
 * "Shared with" means they paid or hold a share, not merely that they paid, so the
 * answer covers the whole history between the two people. See SelectFilter for the
 * URL mechanics.
 *
 * The options arrive as an unresolved promise and are read here with `use`, so the
 * page streams instead of holding the expense list back for a control beside it.
 * A failed request leaves no options and SelectFilter renders nothing: the list is
 * the point of the page, and it is better to lose a filter than the page with it.
 */
export default function ParticipantFilter({
  participantsPromise,
  selected,
}: {
  participantsPromise: Promise<ApiResponse<BasicUserDetails[]>>;
  selected?: string;
}) {
  const [participants] = use(participantsPromise);

  const options = useMemo(
    () => (participants ?? []).map(participant => ({
      value: participant.id,
      label: participant.name,
    })),
    [participants],
  );

  return (
    <SelectFilter
      paramName="participant"
      label="Filter expenses by person"
      allOptionLabel="All people"
      options={options}
      selected={selected}
      icon={UserIcon}
    />
  );
}
