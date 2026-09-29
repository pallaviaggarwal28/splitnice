// Accepts a callbackUrl from the query string only if it points back at this site.
// "https://evil.com" is rejected by the leading-slash check; "//evil.com" gets past
// that one but is protocol-relative, so the browser resolves it to another origin.
export const safeCallbackUrl = (value: string | null, fallback = '/dashboard') => {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  return value;
};
