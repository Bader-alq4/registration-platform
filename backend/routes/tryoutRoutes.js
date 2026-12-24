// routes/tryoutRoutes.js
const express       = require('express');
const { body, validationResult } = require('express-validator');
const rateLimit     = require('express-rate-limit');
const router        = express.Router();
const { protect }   = require('../middlewares/authMiddleware');
const {
  registerForTryout,
  getMyTryout,
} = require('../controllers/tryoutController');

// ───────────── Validation rules ────────────────────────────────────────────
const registerTryoutValidation = [
  body('age_group')
    .notEmpty().withMessage('age_group is required.')
    .isIn([
      'U13 Boys', 'U14 Boys', 'U15 Boys','U16 Boys', 'U17 Boys', 'U18 Boys','U15 Girls','U17 Girls'
    ]).withMessage('age_group must be one of: U13 Boys, U14 Boys, U15 Boys, U16 Boys, U17 Boys, U18 Boys, U15 Girls, U17 Girls.'),
  body('payment_method')
    .notEmpty().withMessage('payment_method is required.')
    .isIn(['cash', 'stripe']).withMessage('payment_method must be "cash" or "stripe".'),
];

// ───────────── Rate-limit to prevent spam ────────────────────────────────────
const registerLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,  // 5 minutes
  max:      5,              // 5 attempts per IP per window
  message:  'Too many register attempts; please try again later.',
});

// ───────────── Middleware to collect validation errors ───────────────────────
const checkValidationResults = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// ───────────── Routes ────────────────────────────────────────────────────────

// POST /api/tryouts/register
router.post(
  '/register',
  protect,
  registerLimiter,               // ← rate-limit here
  registerTryoutValidation,
  checkValidationResults,
  registerForTryout
);

// GET /api/tryouts/my
router.get(
  '/my',
  protect,
  getMyTryout
);

module.exports = router;
