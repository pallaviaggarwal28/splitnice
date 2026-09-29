/**
 * Date and time presentation.
 *
 * All default to the sv-SE locale, matching the money helpers, so a date and an amount
 * rendered side by side never disagree about which conventions they are following.
 */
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

/**
 * A calendar day as YYYY-MM-DD, the form both `<input type="date">` and the spending
 * API use.
 *
 * Built from the local date parts rather than `toISOString()`, which converts to UTC
 * first: for anyone east of Greenwich, `toISOString()` on a date near midnight
 * reports the previous day, silently shifting a report window by one day.
 */
export const toIsoDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/** Matches DEFAULT_REPORT_WINDOW_DAYS in the backend's app/util/date_util.py. */
export const DEFAULT_SPEND_WINDOW_DAYS = 365;

/**
 * The trailing twelve months, ending today.
 *
 * Resolved explicitly rather than left to the backend's own default, so the date
 * inputs can show the user which window they are actually looking at.
 */
export const defaultSpendWindow = (today: Date = new Date()) => {
  const from = new Date(today);
  from.setDate(from.getDate() - DEFAULT_SPEND_WINDOW_DAYS);
  return { fromDate: toIsoDate(from), toDate: toIsoDate(today) };
};
