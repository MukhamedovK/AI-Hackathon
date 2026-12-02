export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'Invalid request.',
        details: result.error.issues.map(({ path, message }) => ({
          field: path.join('.'),
          message,
        })),
      });
    }

    req.body = result.data;
    next();
  };
}

export function requireMerchant(req, res, next) {
  if (req.user.role !== 'merchant' || ['pending', 'pending_creation', 'rejected'].includes(req.user.companyStatus)) throw new HttpError(403, 'A merchant account is required.');
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'An administrator account is required.');
  res.set('Cache-Control', 'no-store');
  next();
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.code === 11000) return res.status(409).json({ error: 'Phone number already registered.' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });

  console.error('Request failed', {
    method: req.method,
    route: req.route?.path,
    error: error.name,
  });
  return res.status(500).json({ error: 'Internal server error.' });
}
