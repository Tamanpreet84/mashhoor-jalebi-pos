export class AppError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err, req, res, _next) {
  const status = err?.status || 500;
  const message = err?.message || 'Internal server error';
  if (status >= 500) {
    console.error('[API Error]', err);
  }
  res.status(status).json({
    error: message,
    ...(err?.details ? { details: err.details } : {}),
  });
}
