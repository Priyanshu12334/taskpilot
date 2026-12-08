const { rateLimit } = require('express-rate-limit');

// General API rate limiter for all /api endpoints
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 500, // Max 500 requests per 15 minutes per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.path === '/health'
    || req.originalUrl === '/api/health'
    || (req.method === 'GET' && req.originalUrl.split('?')[0].replace(/\/$/, '') === '/api/notifications'),
  message: {
    message: 'Too many requests from this IP, please try again after 15 minutes.'
  }
});

// Authenticated notification reads use a per-user budget so shared IPs and
// other dashboard reads do not exhaust the general API limit.
const notificationReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
  message: {
    message: 'Too many notification requests. Please try again in a few minutes.'
  }
});

const isDemoLoginEmail = (req) => req.body?.email === 'admin@demo.com'
  || req.body?.email === 'member@demo.com';

// Strict rate limiter remains in place for every non-demo login.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // Max 10 login attempts per 15 minutes per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: isDemoLoginEmail,
  message: {
    message: 'Too many login attempts from this IP, please try again after 15 minutes.'
  }
});

// Demo buttons can be used frequently during walkthroughs, while still having a separate per-IP cap.
const demoAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => !isDemoLoginEmail(req),
  message: {
    message: 'Too many demo login attempts from this IP, please try again after 15 minutes.'
  }
});

// Rate limiter for user registrations (prevents spam account creation)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10, // Max 10 registrations per hour per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    message: 'Too many accounts created from this IP, please try again after an hour.'
  }
});

// Rate limiter for AI task description generation (protects Gemini API quota)
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20, // Max 20 AI generation requests per 15 minutes per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    message: 'Too many AI generation requests, please try again after 15 minutes.'
  }
});

// Rate limiter for contact / support message submissions (prevents form spam)
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // Max 10 messages per 15 minutes per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    message: 'Too many contact messages submitted, please try again after 15 minutes.'
  }
});

// Rate limiter for password updates
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // Max 10 password update attempts per 15 minutes per IP
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    message: 'Too many password update attempts, please try again after 15 minutes.'
  }
});

module.exports = {
  apiLimiter,
  notificationReadLimiter,
  authLimiter,
  demoAuthLimiter,
  registerLimiter,
  aiLimiter,
  contactLimiter,
  passwordLimiter
};
