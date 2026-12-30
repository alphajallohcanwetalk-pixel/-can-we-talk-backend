import * as Sentry from '@sentry/node';
import { logAppError } from './errorLog.js';

const SORRY = 'Something went wrong on our side. Please try again in a moment.';

// Routes answer a database failure with its own wording. Staff may read that; a visitor gets a plain
// sentence. An address that holds no valid id is simply not found.
export function plainErrors(req, res, next) {
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode === 500 && body?.error) {
      if (/invalid input syntax for type uuid/.test(body.error)) { res.status(404); return json({ error: 'Not found' }); }
      if (!req.staff) {
        console.error(JSON.stringify({ type: 'error', request_id: req.requestId, message: body.error, path: req.path }));
        return json({ error: SORRY, request_id: req.requestId });
      }
    }
    return json(body);
  };
  next();
}

export function finalError(err, req, res, next) {
  // What the sender did wrong (broken JSON, too long, a damaged address) is told to the sender and
  // is no fault to log.
  const status = Number(err.status || err.statusCode);
  if (status >= 400 && status < 500 && !res.headersSent) {
    const error = status === 413 ? 'This is too long to save in one go. Please shorten it or split it in two.'
      : err instanceof SyntaxError ? 'Invalid JSON' : 'That request could not be read.';
    return res.status(status).json({ error });
  }
  console.error(JSON.stringify({ type: 'error', request_id: req.requestId, message: err.message, path: req.path }));
  if (process.env.SENTRY_DSN) Sentry.captureException(err, { tags: { request_id: req.requestId, path: req.path } });
  // Kept for the developer panel. Never awaited: logging must not delay or fail the answer.
  logAppError({ error: err, req, status: 500 });
  if (res.headersSent) return next(err);
  res.status(500).json({ error: SORRY, request_id: req.requestId });
}
