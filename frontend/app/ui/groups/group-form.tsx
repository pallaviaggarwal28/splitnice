'use client';

import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import { Button } from '@/app/ui/button';
import { BasicUserDetails, GroupDetails, GroupFormState } from '@/app/lib/definitions';
import { ParticipantOption, toParticipantOption } from '@/app/ui/common/participant-option';
import { useParticipantSearch } from '@/app/ui/common/use-participant-search';
import ParticipantMultiSelect from '@/app/ui/common/participant-multi-select';
import ErrorMessage from '@/app/ui/common/error-message';
import FormErrorBanner from '@/app/ui/common/form-error-banner';

type GroupFormProps = {
  submitLabel: string;
  cancelHref: string;
} & (
  | {
      mode: 'create';
      /** People the user already shares a balance with, as the initial suggestions. */
      participants: BasicUserDetails[];
      // Takes the picked members first so the form can bind them: they are client
      // state, so the page cannot supply them the way it supplies a group id.
      action: (memberIds: string[], _prevState: GroupFormState, formData: FormData) => Promise<GroupFormState>;
      initialGroup?: never;
    }
  | {
      mode: 'edit';
      participants?: never;
      /** Already bound to the group id by the page. */
      action: (_prevState: GroupFormState, formData: FormData) => Promise<GroupFormState>;
      initialGroup: GroupDetails;
    }
);

/** Stable empty list, so editing does not hand the memo a fresh array each render. */
const NO_PARTICIPANTS: BasicUserDetails[] = [];

/**
 * Create or edit a group.
 *
 * Members are only pickable while creating, and the two modes are separate variants
 * rather than optional props so that an edit action cannot be handed a member picker.
 * Editing an existing group deliberately offers no member list: adding, leaving and
 * removing each carry rules the backend enforces per person - only an admin may remove
 * someone else, and nobody leaves before they are settled - which a whole-list diff
 * would quietly bypass. Those live on the group's own page instead.
 */
export default function GroupForm(props: GroupFormProps) {
  const { submitLabel, cancelHref, initialGroup } = props;
  const isEditing = props.mode === 'edit';

  // Read off props before memoising: `props` itself is a new object every render, so
  // depending on it would defeat the memo.
  const participants = props.mode === 'create' ? props.participants : NO_PARTICIPANTS;
  const knownOptions = useMemo<ParticipantOption[]>(
    () => participants.map(toParticipantOption),
    [participants],
  );

  const [selectedMembers, setSelectedMembers] = useState<ParticipantOption[]>([]);

  const { options: memberOptions, isSearching, filterOptions } = useParticipantSearch(knownOptions);

  const boundAction =
    props.mode === 'create'
      ? props.action.bind(null, selectedMembers.map(member => member.value))
      : props.action;

  const [formState, formAction, isPending] = useActionState(boundAction, {} as GroupFormState);

  return (
    <form action={formAction}>
      <div className="rounded-md bg-gray-50 p-4 md:p-6">
        <div className="mb-4">
          <label htmlFor="name" className="mb-2 block text-sm font-medium">
            Group name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            maxLength={100}
            defaultValue={initialGroup?.name ?? ''}
            placeholder="e.g. Flat 3B, Italy trip"
            className={`peer block w-full rounded-md border py-2 pl-3 text-sm outline-2 placeholder:text-gray-500 ${
              formState?.name
                ? 'border-red-500 bg-red-50 outline-red-500'
                : 'border-gray-200 outline-gray-200'
            }`}
            aria-describedby="name-error"
          />
          {formState?.name ? <ErrorMessage field="name-error" error={formState.name} /> : null}
        </div>

        <div className="mb-4">
          <label htmlFor="description" className="mb-2 block text-sm font-medium">
            Description <span className="text-gray-500">(optional)</span>
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={500}
            defaultValue={initialGroup?.description ?? ''}
            placeholder="What is this group for?"
            className={`peer block w-full rounded-md border py-2 pl-3 text-sm outline-2 placeholder:text-gray-500 ${
              formState?.description
                ? 'border-red-500 bg-red-50 outline-red-500'
                : 'border-gray-200 outline-gray-200'
            }`}
            aria-describedby="description-error"
          />
          {formState?.description ? (
            <ErrorMessage field="description-error" error={formState.description} />
          ) : null}
        </div>

        {isEditing ? null : (
          <>
            <ParticipantMultiSelect
              id="members"
              label="Add members"
              placeholder="Select members"
              options={memberOptions}
              value={selectedMembers}
              onChange={setSelectedMembers}
              filterOptions={filterOptions}
              isSearching={isSearching}
              error={formState?.memberIds}
            />
            <p className="-mt-2 text-xs text-gray-500">
              You join as the group admin, so pick at least one other person.
            </p>
          </>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-4">
        <FormErrorBanner
          error={formState.error}
          errorType={formState.errorType}
          fatalNotice={
            isEditing
              ? 'The form has been reset to the original values. Please try again.'
              : 'The form has been cleared. Please try again.'
          }
        />
        <div className="flex justify-end gap-4">
          <Link
            href={cancelHref}
            className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-200"
          >
            Cancel
          </Link>
          <Button type="submit" aria-disabled={isPending} disabled={isPending}>
            {isPending ? 'Saving...' : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
