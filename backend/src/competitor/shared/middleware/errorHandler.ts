import { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

function errorCode(statusCode: number): string {
  if (statusCode === 400) return 'VALIDATION_ERROR';
  if (statusCode === 401) return 'UNAUTHENTICATED';
  if (statusCode === 403) return 'FORBIDDEN';
  if (statusCode === 404) return 'NOT_FOUND';
  if (statusCode === 409) return 'CONFLICT';
  if (statusCode === 429) return 'RATE_LIMITED';
  if (statusCode === 503) return 'SERVICE_UNAVAILABLE';
  return 'REQUEST_ERROR';
}

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  void _next;
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      data: null,
      error: { code: errorCode(err.statusCode), ...(err.field ? { field: err.field } : {}) },
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ success: false, message: 'Invalid JSON request body.', data: null, error: { code: 'INVALID_JSON' } });
    return;
  }

  console.error('[Express Error]', err.name || 'Error');
  res.status(500).json({ success: false, message: 'An unexpected internal server error occurred.', data: null, error: { code: 'INTERNAL_ERROR' } });
}
