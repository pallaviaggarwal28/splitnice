import Link from 'next/link';

/**
 * Shared appearance for the way out of a blocked confirmation dialog.
 *
 * Deliberately blue, not red. It appears inside the dialog's error panel, but the
 * action itself is ordinary navigation or a fresh start - red is reserved for controls
 * that destroy or remove something, so using it here would mean the colour no longer
 * tells the user anything. The red already on screen is the error panel and its
 * warning icon, which is what actually carries the severity.
 */
const errorActionStyles =
  'inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700';

/**
 * Navigates away to where the blocker can be resolved.
 *
 * Shared because the same affordance appears wherever an outstanding balance blocks
 * an action - leaving a group, archiving one, closing an account - and those should
 * not drift apart in wording or appearance.
 */
export function ErrorActionLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={errorActionStyles}>
      {children}
    </Link>
  );
}

/**
 * Resolves the blocker in place, for when the way past it is another action on this
 * same page rather than somewhere to navigate to.
 */
export function ErrorActionButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className={errorActionStyles}>
      {children}
    </button>
  );
}
