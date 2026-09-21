/**
 * Structured error type for API responses
 */
export type ApiError = {
  message: string;
  statusCode?: number;
  code?: string;
};

/**
 * Standard API response type used across the application
 * Tuple: [data, error] - one is always null
 */
export type ApiResponse<T> = [T | null, ApiError | null];

/**
 * Parse error into structured ApiError
 */
export const parseError = (error: unknown): ApiError => {
  if (typeof error === 'string') {
    return {
      message: error,
      code: 'PARSE_ERROR',
    };
  }

  if (error instanceof Error) {
    return {
      message: error.message,
      code: error.name,
    };
  }

  return {
    message: 'An unknown error occurred',
    code: 'UNKNOWN_ERROR',
  };
};

/**
 * Extract status code from error message or response
 */
export const extractStatusCode = (input: string): number | undefined => {
  const match = input.match(/(\d{3})/);
  return match ? parseInt(match[1], 10) : undefined;
};

/**
 * Create structured ApiError from HTTP response
 */
export const createApiError = (status: number, statusText: string, detail?: string, code?: string): ApiError => {
  return {
    message: detail || `Fetch failed with status: ${status} - ${statusText}`,
    statusCode: status,
    code: code ?? `HTTP_${status}`,
  };
};

/**
 * Check if error is a 404 Not Found error
 */
export const isNotFoundError = (error: ApiError | null): boolean => {
  return error?.statusCode === 404 || error?.code === 'HTTP_404';
};

/**
 * True when nothing the user could retype would change the outcome: the request never
 * reached the backend, the backend failed on its own account, or it rejected the
 * payload's shape.
 *
 * A missing statusCode means the fetch itself threw (backend down, connection refused,
 * unparseable body), since createApiError always sets one. 422 is FastAPI's request-body
 * validation, which only fires when this client has drifted from the API - it is never
 * the user's doing, and its detail is a list of objects with nothing readable to show.
 *
 * 400 is deliberately absent: the backend raises it for business rules with a readable
 * detail, which the user can act on. A 400 from contract drift is then misclassified as
 * recoverable, but discarding the form would not help there either - the retry fails
 * identically - so keeping what was typed is the safer default.
 */
export const isUnrecoverableError = (error: ApiError | null): boolean =>
  !!error &&
  (error.statusCode === undefined || error.statusCode >= 500 || error.statusCode === 422);

/** Account state behind an auth failure, as far as the UI is allowed to know. */
export type AuthErrorCategories = 'unauthenticated' | 'deactivated' | 'userNotFound';

/**
 * Classify a failure from the auth endpoints, or from a fetch of the current user's
 * own profile. Returns null when the failure is not about the account.
 *
 * 404 and 410 collapse into one category on purpose: the backend separates "retired
 * tombstone" from "grace period lapsed", but telling an unauthenticated caller which
 * one applies reveals whether an email ever had an account here.
 *
 * Not for expense or balance calls, where 403 means "not allowed to touch this row"
 * and 404 means the row is missing - use isNotFoundError for those.
 */
export const authErrorClassification = (
  error: ApiError | null,
): AuthErrorCategories | null => {
  switch (error?.statusCode) {
    case 401:
      return 'unauthenticated';
    case 403:
      return 'deactivated';
    case 404:
    case 410:
      return 'userNotFound';
    default:
      return null;
  }
};

/**
 * Error kinds the login form can display. Shared so that authenticate, LoginForm and
 * LoginErrorDisplay agree by type rather than by matching string literals - the form
 * hides its own signup link when LoginErrorDisplay is already showing one, and a typo
 * in either would quietly render two.
 */
export type LoginErrorType = AuthErrorCategories | 'error' | 'validation';
