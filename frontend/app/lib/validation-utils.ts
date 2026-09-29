/**
 * Small validation predicates that are safe to run in the browser.
 *
 * Kept apart from validation-schemas.ts on purpose: that module pulls in zod, and
 * these are used by client components, where importing a schema library to answer
 * "does this look like an email address?" would land in the browser bundle for no
 * benefit.
 */
const validEmailRegex = RegExp(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)

export const isValidEmail = (email: string) => validEmailRegex.test(email);

const validUuidRegex = RegExp(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
);

/**
 * Shape check for an id that came from a URL, before it is passed to the backend.
 *
 * The backend types these as UUIDs and answers 422 for anything else - a failure the
 * user cannot act on, and which would surface as "something went wrong" rather than
 * as the ignored filter it really is. Says nothing about whether the id exists.
 */
export const isValidUuid = (value: string | undefined): boolean =>
  !!value && validUuidRegex.test(value);
