'use client';

import { FunnelIcon } from '@heroicons/react/24/outline';
import SelectFilter from '@/app/ui/common/select-filter';
import { CATEGORY_SELECT_OPTIONS } from './category-meta';

/** Restricts the expense list to a single category. See SelectFilter for the mechanics. */
export default function CategoryFilter({ selected }: { selected?: string }) {
  return (
    <SelectFilter
      paramName="category"
      label="Filter expenses by category"
      allOptionLabel="All categories"
      options={CATEGORY_SELECT_OPTIONS}
      selected={selected}
      icon={FunnelIcon}
    />
  );
}
