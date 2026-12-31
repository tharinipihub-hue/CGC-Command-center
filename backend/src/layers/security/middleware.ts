import { Request, Response, NextFunction } from 'express';
import { ZodError, ZodSchema } from 'zod';
import { AppError, ApiResponse } from './errors';

export function validateRequest(schemas: {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.query) req.query = schemas.query.parse(req.query) as Request['query'];
      if (schemas.params) req.params = schemas.params.parse(req.params) as Request['params'];
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const firstIssue = err.issues?.[0];
        const fieldPath = firstIssue?.path?.length ? `${firstIssue.path.join('.')}: ` : '';
        const detailMsg = firstIssue?.message ? `${fieldPath}${firstIssue.message}` : 'Request validation failed';
        next(
          new AppError(400, 'VALIDATION_ERROR', detailMsg, err.flatten())
        );
        return;
      }
      next(err);
    }
  };
}

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response<ApiResponse>,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  const errAny = err as { name?: string; code?: string; type?: string; statusCode?: unknown; status?: unknown };
  if (errAny.name === 'MulterError') {
    const isTooLarge = errAny.code === 'LIMIT_FILE_SIZE';
    res.status(isTooLarge ? 413 : 400).json({
      success: false,
      error: {
        code: isTooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR',
        message: isTooLarge
          ? 'Uploaded file exceeds the 50 MB limit. Please upload a smaller PDF/DOCX/TXT file.'
          : err.message || 'File upload failed.',
      },
    });
    return;
  }

  if (errAny.type === 'entity.too.large' || errAny.status === 413 || errAny.statusCode === 413) {
    res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Email payload exceeds 25 MB. Try using smaller images or image URLs.',
      },
    });
    return;
  }

  const httpStatus = errAny.statusCode;
  if (typeof httpStatus === 'number' && httpStatus >= 400 && httpStatus < 600) {
    res.status(httpStatus).json({
      success: false,
      error: {
        code: httpStatus === 403 ? 'FORBIDDEN' : httpStatus === 401 ? 'UNAUTHORIZED' : 'REQUEST_ERROR',
        message: err.message,
      },
    });
    return;
  }

  console.error('[UnhandledError]', err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
}
