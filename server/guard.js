import crypto from 'crypto';

// Fixed-window, per-IP counter. In memory only, which is fine for one instance.
function limiter(max, windowMs) {
  const hits = new Map();
  return {
    blocked(ip) {
      const h = hits.get(ip);
      return !!h && Date.now() < h.reset && h.count >= max;
    },
    hit(ip) {
      const now = Date.now();
      const h = hits.get(ip);
      if (!h || now >= h.reset) hits.set(ip, { count: 1, reset: now + windowMs });
      else h.count++;
    },
  };
}

const failedLogins = limiter(10, 15 * 60 * 1000);
const tooMany = { error: 'Too many attempts. Try again in a few minutes.' };

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();

// Constant-time comparison. Fails closed if ADMIN_KEY isn't configured.
export function isAdminKey(key) {
  const expected = process.env.ADMIN_KEY;
  if (!expected || !key) return false;
  return crypto.timingSafeEqual(digest(key), digest(expected));
}

// Guards every route that changes the bot or places an order. Wrong keys count
// against the same limit as the login box, so neither can be used to guess.
export function requireAdmin(req, res, next) {
  if (failedLogins.blocked(req.ip)) return res.status(429).json(tooMany);
  if (!isAdminKey(req.get('x-admin-key'))) {
    failedLogins.hit(req.ip);
    return res.status(401).json({ error: 'Admin key required' });
  }
  next();
}

export function verifyLogin(req, res) {
  if (failedLogins.blocked(req.ip)) return res.status(429).json(tooMany);
  const admin = isAdminKey(req.body?.key);
  if (!admin) failedLogins.hit(req.ip);
  res.json({ admin });
}

// For public routes that spend AI quota: visitors can still use them, but one
// visitor can't drain the free tier the bot also depends on.
export function rateLimit(max, windowMs) {
  const l = limiter(max, windowMs);
  return (req, res, next) => {
    if (l.blocked(req.ip)) return res.status(429).json(tooMany);
    l.hit(req.ip);
    next();
  };
}
