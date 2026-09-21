'use client';

import { UserCircleIcon } from '@heroicons/react/24/outline';
import { MultiSelect, Option } from 'react-multi-select-component';
import { ParticipantOption } from './expense-form-values';
import ErrorMessage from './error';

interface ParticipantsFieldProps {
  options: ParticipantOption[];
  value: ParticipantOption[];
  onChange: (selected: ParticipantOption[]) => void;
  filterOptions: (options: Option[], filter: string) => Option[];
  isSearching: boolean;
  error?: string[];
}

export default function ParticipantsField({
  options,
  value,
  onChange,
  filterOptions,
  isSearching,
  error,
}: ParticipantsFieldProps) {
  return (
    <div className="mb-4">
      <span id="participants-label" className="mb-3 block text-sm font-medium">
        Choose participants
      </span>
      {/*
        MultiSelect's search box is a plain text input inside this form, and the
        library deliberately leaves Enter alone there (it only preventDefaults for
        non-text targets). Enter therefore reaches the form and triggers implicit
        submission, submitting a half-filled expense. Nothing in the widget acts on
        Enter in the search box, so swallowing it costs no behaviour - and every
        other key exits on the first comparison, leaving the filter untouched.
      */}
      <div
        className="relative"
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          const target = event.target;
          if (target instanceof HTMLInputElement && target.type === 'text') {
            event.preventDefault();
          }
        }}
      >
        <MultiSelect
          className={`peer block w-full cursor-pointer rounded-md border py-2 pl-10 text-sm outline-2 placeholder:text-gray-500 ${
            error ? 'border-red-500 bg-red-50 outline-red-500' : 'border-gray-200 outline-gray-200'
          }`}
          options={options}
          onChange={onChange}
          filterOptions={filterOptions}
          isLoading={isSearching}
          value={value}
          labelledBy="participants-label"
          valueRenderer={(selected) =>
            selected.length === 0 ? 'Select participants' : selected.map(p => p.label).join(', ')
          }
          aria-describedby="participants-error"
        />
        <UserCircleIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
      </div>
      {error ? <ErrorMessage field="participants-error" error={error} /> : null}
    </div>
  );
}
