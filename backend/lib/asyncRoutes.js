// Express 4 ignores the promise an async route returns, so an error thrown in one never reached the
// error handler in server.js: the visitor waited forever and Node stopped the whole API. Importing
// this file passes those errors on, like Express 5 does (delete it after moving to Express 5).
import Layer from 'express/lib/router/layer.js';

Layer.prototype.handle_request = function handleRequest(req, res, next) {
  const fn = this.handle;
  if (fn.length > 3) return next(); // an error handler, not a route
  try {
    const result = fn(req, res, next);
    if (typeof result?.catch === 'function') result.catch((err) => next(err || new Error('Unknown error')));
  } catch (err) {
    next(err);
  }
};
