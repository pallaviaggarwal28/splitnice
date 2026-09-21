export const formatDateToLocal = (
  dateStr: string,
  locale: string = 'sv-SE',
) => {
  const date = new Date(dateStr);
  const options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  };
  const formatter = new Intl.DateTimeFormat(locale, options);
  return formatter.format(date);
};

const validEmailRegex = RegExp(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)

export const isValidEmail = (email: string) => validEmailRegex.test(email);

export const formatDateTimeToLocal = (
  dateStr: string,
  locale: string = 'sv-SE',
) => {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

export const calculateRelativeTime = (value: Date | string): string => {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';

  const diffSecs = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSecs < 0) return 'just now';

  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);
  const diffYears = Math.floor(diffDays / 365);

  if (diffSecs < 60) return 'just now';
  if (diffMins === 1) return '1 minute ago';
  if (diffMins < 60) return `${diffMins} minutes ago`;
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffWeeks === 1) return '1 week ago';
  if (diffDays < 30) return `${diffWeeks} weeks ago`;
  if (diffMonths === 1) return '1 month ago';
  if (diffDays < 365) return `${diffMonths} months ago`;
  if (diffYears === 1) return '1 year ago';
  return `${diffYears} years ago`;
};

// Accepts a callbackUrl from the query string only if it points back at this site.
// "https://evil.com" is rejected by the leading-slash check; "//evil.com" gets past
// that one but is protocol-relative, so the browser resolves it to another origin.
export const safeCallbackUrl = (value: string | null, fallback = '/dashboard') => {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  return value;
};
