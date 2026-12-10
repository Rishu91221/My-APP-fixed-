export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(message: string, status = 500, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isApiClientError(err: unknown): err is ApiClientError {
  return err instanceof ApiClientError;
}

export function getHttpStatusMessage(status: number): string {
  switch (status) {
    case 400:
      return 'Invalid request parameters';
    case 401:
      return 'Authentication required or session expired';
    case 403:
      return 'Insufficient operator privileges';
    case 404:
      return 'Requested resource not found';
    case 409:
      return 'Resource conflict or state mismatch';
    case 429:
      return 'Rate limit exceeded — retry shortly';
    default:
      if (status >= 500) return 'Upstream control plane error';
      return `HTTP error (${status})`;
  }
}

export function parseApiError(err: unknown): string {
  if (isApiClientError(err)) {
    // 14.9: never show server-side detail for 5xx; log it for the operator and show the generic message.
    if (err.status >= 500) {
      console.error('API server error', err.status, err.message, err.details);
      return getHttpStatusMessage(err.status);
    }
    return err.message || getHttpStatusMessage(err.status);
  }
  if (err instanceof Error) {
    return err.message || 'Unexpected application error';
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err.trim();
  }
  return 'Unknown error occurred';
}
