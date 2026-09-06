import { lusitana } from '@/app/ui/fonts';

type ErrorLayout = 'full' | 'card' | 'inline';

interface ErrorStateProps {
  message?: string;
  title?: string;
  showTitle?: boolean;
  layout?: ErrorLayout;
}

/**
 * Unified error state component with multiple layout options
 * Single source of truth for error UI across the application
 *
 * Layouts:
 * - 'full': Full-width section error with optional title
 * - 'card': Card-formatted error (matches Card component styling)
 * - 'inline': Compact inline error for sections
 */
export function ErrorState({
  message = 'Something went wrong. Please try again.',
  title = 'Error',
  showTitle = false,
  layout = 'full',
}: ErrorStateProps): React.ReactNode {
  // Full-width layout for sections and dashboards
  if (layout === 'full') {
    return (
      <div className="flex w-full flex-col md:col-span-4 lg:col-span-4">
        {showTitle && (
          <h2 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>
            {title}
          </h2>
        )}
        <div className="flex grow items-center justify-center rounded-xl bg-gray-50 p-4">
          <p className="text-gray-500">{message}</p>
        </div>
      </div>
    );
  }

  // Card layout for card-based displays
  if (layout === 'card') {
    return (
      <div className="rounded-xl bg-gray-50 p-2 shadow-sm">
        {showTitle && title && (
          <div className="flex p-4">
            <h3 className="ml-2 text-sm font-medium">{title}</h3>
          </div>
        )}
        <p className="truncate rounded-xl bg-white px-4 py-8 text-center text-sm text-gray-500">
          {message}
        </p>
      </div>
    );
  }

  // Inline layout for compact inline errors
  return (
    <p className="mt-4 text-gray-400">{message}</p>
  );
}
