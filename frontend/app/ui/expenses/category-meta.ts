import type { ComponentType, SVGProps } from 'react';
import {
  BoltIcon,
  BuildingOfficeIcon,
  CakeIcon,
  EllipsisHorizontalCircleIcon,
  FilmIcon,
  HeartIcon,
  HomeModernIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  TruckIcon,
} from '@heroicons/react/24/outline';
import { CATEGORY_OPTIONS, ExpenseCategory } from '@/app/lib/definitions';

/**
 * Presentation for expense categories: wording and iconography.
 *
 * This lives on the client rather than coming from the API because an icon component
 * cannot be serialised over the wire, so a map like this has to exist regardless.
 * Once it does, keeping the label here too costs nothing and gives UI copy exactly
 * one home - the same division already used for Currency, where the backend owns the
 * code and the client owns how it reads.
 *
 * Typed as a total Record, which is the safety net for that duplication: adding a
 * member to ExpenseCategory without an entry here fails the build rather than
 * rendering a raw FOOD_AND_DRINK at a user.
 */
export type CategoryMeta = {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Tailwind classes for the icon chip. Distinct hues so a list scans at a glance. */
  className: string;
  /**
   * The same hue as a literal colour, for the chart, which paints SVG fills and
   * cannot be handed a Tailwind class. Kept beside `className` so a category's chip
   * and its chart slice can never drift apart.
   */
  color: string;
};

export const CATEGORY_METADATA: Record<ExpenseCategory, CategoryMeta> = {
  [ExpenseCategory.FOOD_AND_DRINK]: {
    label: 'Food & Drink',
    icon: CakeIcon,
    className: 'bg-amber-50 text-amber-700',
    color: '#d97706',
  },
  [ExpenseCategory.GROCERIES]: {
    label: 'Groceries',
    icon: ShoppingCartIcon,
    className: 'bg-lime-50 text-lime-700',
    color: '#65a30d',
  },
  [ExpenseCategory.TRANSPORT]: {
    label: 'Transport',
    icon: TruckIcon,
    className: 'bg-sky-50 text-sky-700',
    color: '#0284c7',
  },
  [ExpenseCategory.ACCOMMODATION]: {
    label: 'Accommodation',
    icon: BuildingOfficeIcon,
    className: 'bg-violet-50 text-violet-700',
    color: '#7c3aed',
  },
  [ExpenseCategory.ENTERTAINMENT]: {
    label: 'Entertainment',
    icon: FilmIcon,
    className: 'bg-fuchsia-50 text-fuchsia-700',
    color: '#c026d3',
  },
  [ExpenseCategory.SHOPPING]: {
    label: 'Shopping',
    icon: ShoppingBagIcon,
    className: 'bg-rose-50 text-rose-700',
    color: '#e11d48',
  },
  [ExpenseCategory.UTILITIES]: {
    label: 'Utilities',
    icon: BoltIcon,
    className: 'bg-yellow-50 text-yellow-700',
    color: '#ca8a04',
  },
  [ExpenseCategory.RENT]: {
    label: 'Rent',
    icon: HomeModernIcon,
    className: 'bg-teal-50 text-teal-700',
    color: '#0d9488',
  },
  [ExpenseCategory.HEALTH]: {
    label: 'Health',
    icon: HeartIcon,
    className: 'bg-red-50 text-red-700',
    color: '#dc2626',
  },
  [ExpenseCategory.OTHER]: {
    label: 'Other',
    icon: EllipsisHorizontalCircleIcon,
    className: 'bg-gray-100 text-gray-600',
    color: '#6b7280',
  },
};

/**
 * Metadata for a category code, tolerating one this build does not know about.
 *
 * The backend can be a release ahead of the browser holding this page, so a stored
 * code may arrive that is not in the enum yet. Falling back to "Other" keeps the row
 * readable; throwing would take out the whole expense list over a label.
 */
export function categoryMeta(category: ExpenseCategory | string | null | undefined): CategoryMeta {
  return CATEGORY_METADATA[category as ExpenseCategory] ?? CATEGORY_METADATA[ExpenseCategory.OTHER];
}

export function categoryLabel(category: ExpenseCategory | string | null | undefined): string {
  return categoryMeta(category).label;
}

/** The picker's options, paired with their wording. */
export const CATEGORY_SELECT_OPTIONS = CATEGORY_OPTIONS.map((category) => ({
  value: category,
  label: CATEGORY_METADATA[category].label,
}));
