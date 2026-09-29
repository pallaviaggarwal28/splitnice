import clsx from 'clsx';
import { ExpenseCategory } from '@/app/lib/definitions';
import { categoryMeta } from './category-meta';

/**
 * The category of an expense, as an icon chip with an optional label.
 *
 * Icon-only is the default because the expense table is already wide and a category
 * is a scanning aid there, not a thing to read word by word. The label is still
 * exposed to assistive technology and as a tooltip, so icon-only never means unlabelled.
 */
export default function CategoryBadge({
  category,
  showLabel = false,
  className,
}: {
  category: ExpenseCategory | string | null | undefined;
  showLabel?: boolean;
  className?: string;
}) {
  const { label, icon: Icon, className: toneClasses } = categoryMeta(category);
  // Only the bare icon needs a tooltip. When the label is already rendered next to it,
  // a tooltip would just repeat text the user can read.
  const isIconOnly = !showLabel;

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium',
        toneClasses,
        className,
      )}
      title={isIconOnly ? label : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {isIconOnly ? <span className="sr-only">{label}</span> : label}
    </span>
  );
}
