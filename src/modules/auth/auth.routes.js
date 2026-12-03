const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const validate = require('../../middleware/validate');
const { protect } = require('../../middleware/auth');
const v = require('./auth.validation');
const c = require('./auth.controller');

// Strict limiter for sensitive endpoints (brute-force protection)
const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'fail', message: 'Too many attempts, try again later' },
});

router.post('/register', validate(v.register), c.register);
router.get('/verify-email', validate(v.verifyEmail), c.verifyEmail);
router.post('/resend-verification', strictLimiter, validate(v.emailOnly), c.resendVerification);

router.post('/login', strictLimiter, validate(v.login), c.login);
router.post('/refresh', validate(v.refresh), c.refresh);
router.post('/logout', validate(v.refresh), c.logout);
router.post('/logout-all', protect, c.logoutAll);

router.post('/forgot-password', strictLimiter, validate(v.emailOnly), c.forgotPassword);
router.post('/reset-password', strictLimiter, validate(v.resetPassword), c.resetPassword);

router.post('/google', validate(v.google), c.google);

module.exports = router;
