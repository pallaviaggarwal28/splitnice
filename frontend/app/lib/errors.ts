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
export const createApiError = (status: number, statusText: string): ApiError => {
  return {
    message: `Fetch failed with status: ${status} - ${statusText}`,
    statusCode: status,
    code: `HTTP_${status}`,
  };
};

/**
 * Check if error is a 404 Not Found error
 */
export const isNotFoundError = (error: ApiError | null): boolean => {
  return error?.statusCode === 404 || error?.code === 'HTTP_404';
};

/**
 * Check if error is a validation error
 */
export const isValidationError = (error: ApiError | null): boolean => {
  return error?.statusCode === 422 || error?.code === 'VALIDATION_ERROR';
};
