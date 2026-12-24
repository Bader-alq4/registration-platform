const express = require('express');
const { body, param, validationResult } = require('express-validator');
const validator = require('validator'); // ← needed for safe email sanitizer
const { validatePassword }         = require('../controllers/authController');
const authController               = require('../controllers/authController');
const { protect }                  = require('../middlewares/authMiddleware');

const router = express.Router();

/* ──────────────────────────────────────────────────────────────────────────────
   Safe email sanitizer: keeps dots and +tags; only lowercases & trims.
   (Prevents Gmail dot-stripping while still normalizing sensibly.)
────────────────────────────────────────────────────────────────────────────── */
const safeNormalizeEmail = (value) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  const normalized = validator.normalizeEmail(trimmed, {
    all_lowercase: true,
    gmail_remove_dots: false,
    gmail_remove_subaddress: false,
    gmail_convert_googlemaildotcom: false,
    outlookdotcom_remove_subaddress: false,
    yahoo_remove_subaddress: false,
    icloud_remove_subaddress: false,
  });
  return normalized || trimmed.toLowerCase();
};

// ────────────────────────────────────────────────────────────────────────────────
/* 1. Validation chains for various routes */
// ────────────────────────────────────────────────────────────────────────────────

// 1.1. Signup validation
const signupValidation = [
  body('first_name')
    .trim()
    .notEmpty().withMessage('First name is required.')
    .isLength({ max: 50 }).withMessage('First name cannot exceed 50 characters.'),

  body('last_name')
    .trim()
    .notEmpty().withMessage('Last name is required.')
    .isLength({ max: 50 }).withMessage('Last name cannot exceed 50 characters.'),

  body('email')
    .trim()
    .notEmpty().withMessage('Email is required.')
    .isEmail().withMessage('Invalid email format.')
    .customSanitizer(safeNormalizeEmail) // ← was .normalizeEmail()
    .isLength({ max: 100 }).withMessage('Email cannot exceed 100 characters.'),

  body('password')
    .notEmpty().withMessage('Password is required.')
    .custom(pwd => {
      const result = validatePassword(pwd);
      if (!result.isValid) throw new Error(result.message);
      return true;
    })
    .isLength({ max: 128 }).withMessage('Password cannot exceed 128 characters.'),

  body('phone_number')
    .trim()
    .notEmpty().withMessage('Phone number is required.')
    .matches(/^1?\d{10}$/).withMessage('Invalid Canadian phone number.'),

  body('date_of_birth')
    .notEmpty().withMessage('Date of birth is required.')
    .isISO8601().withMessage('Date of birth must be a valid date (YYYY-MM-DD).'),

  body('emergency_contact_name')
    .trim()
    .notEmpty().withMessage('Emergency contact name is required.')
    .isLength({ max: 50 }).withMessage('Emergency contact name cannot exceed 50 characters.'),

  body('emergency_contact_relationship')
    .trim()
    .notEmpty().withMessage('Emergency contact relationship is required.')
    .isLength({ max: 50 }).withMessage('Emergency contact relationship cannot exceed 50 characters.'),

  body('emergency_contact_phone')
    .trim()
    .notEmpty().withMessage('Emergency contact phone is required.')
    .matches(/^1?\d{10}$/).withMessage('Invalid Canadian phone number.'),

  // REQUIRED + safe normalization (was optional + normalizeEmail)
  body('emergency_contact_email')
    .trim()
    .notEmpty().withMessage('Emergency contact email is required.')
    .isEmail().withMessage('Invalid emergency contact email format.')
    .customSanitizer(safeNormalizeEmail),

  body('parent_consent')
    .isBoolean().withMessage('Parent consent must be true or false.'),
];

// 1.2. Login validation
const loginValidation = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required.')
    .isEmail().withMessage('Invalid email format.')
    .customSanitizer(safeNormalizeEmail) // ← was .normalizeEmail()
    .isLength({ max: 100 }).withMessage('Email cannot exceed 100 characters.'),

  body('password')
    .notEmpty().withMessage('Password is required.')
    .isLength({ max: 128 }).withMessage('Password cannot exceed 128 characters.'),
];

// 1.3. Resend verification validation
const resendVerificationValidation = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required.')
    .isEmail().withMessage('Invalid email format.')
    .customSanitizer(safeNormalizeEmail), // ← was .normalizeEmail()
];

// 1.4. Forgot-password validation
const forgotPasswordValidation = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required.')
    .isEmail().withMessage('Invalid email format.')
    .customSanitizer(safeNormalizeEmail), // ← was .normalizeEmail()
];

// 1.5. Reset-password validation
const resetPasswordValidation = [
  param('token')
    .notEmpty().withMessage('Reset token is required.')
    .isHexadecimal().withMessage('Invalid reset token format.'),
  body('password')
    .notEmpty().withMessage('New password is required.')
    .custom(pwd => {
      const result = validatePassword(pwd);
      if (!result.isValid) throw new Error(result.message);
      return true;
    }),
];

// 1.6. Verify-email validation
const verifyEmailValidation = [
  param('rawToken')
    .notEmpty().withMessage('Verification token is required in URL.')
    .isHexadecimal().withMessage('Invalid verification token format.'),
];

// ────────────────────────────────────────────────────────────────────────────────
// 2. Middleware to handle validation results
// ────────────────────────────────────────────────────────────────────────────────
const checkValidationResults = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// ────────────────────────────────────────────────────────────────────────────────
// 3. Public routes
// ────────────────────────────────────────────────────────────────────────────────

// 3.1. Registration (signup)
router.post(
  '/register',
  signupValidation,
  checkValidationResults,
  authController.registerUser
);

// 3.2. Login
router.post(
  '/login',
  loginValidation,
  checkValidationResults,
  authController.loginUser
);

// Logout
router.post('/logout', authController.logout);

// 3.3. Refresh token (uses HTTP-only cookie)
router.post(
  '/refresh-token',
  authController.refreshToken
);

// 3.4. Verify email
router.get(
  '/verify/:rawToken',
  verifyEmailValidation,
  checkValidationResults,
  authController.verifyEmail
);

// 3.5. Resend verification email
router.post(
  '/resend-verification',
  resendVerificationValidation,
  checkValidationResults,
  authController.resendVerificationEmail
);

// 3.6. Forgot password (send reset link)
router.post(
  '/forgot-password',
  forgotPasswordValidation,
  checkValidationResults,
  authController.forgotPassword
);

// 3.7. Reset password (using token in URL)
router.post(
  '/reset-password/:token',
  resetPasswordValidation,
  checkValidationResults,
  authController.resetPassword
);

// ────────────────────────────────────────────────────────────────────────────────
// 4. Protected example route (requires valid JWT)
// ────────────────────────────────────────────────────────────────────────────────
router.get(
  '/dashboard',
  protect,
  (req, res) => {
    res.json({ message: `Welcome User ${req.user.id}! This is your dashboard.` });
  }
);

module.exports = router;
