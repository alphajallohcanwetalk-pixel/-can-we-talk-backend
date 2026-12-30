import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

// A limit per visitor. req.ip is Render's own inner proxy, the same for everybody, so all visitors
// shared one allowance. Cloudflare, in front of Render, writes the visitor's address in
// cf-connecting-ip itself and drops any value a visitor sends.
export const limit = (minutes, max, extra = {}) => rateLimit({
  windowMs: minutes * 60 * 1000,
  limit: max,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.get('cf-connecting-ip') || req.ip),
  message: { error: 'That was a lot of requests in a short time. Please wait a few minutes and try again.' },
  ...extra,
});
