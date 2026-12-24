// controllers/authController.js

const pool = require('../config/db');
const logger = require('../utils/logger');
const sendEmail = require('../utils/email');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/user');
const crypto = require('crypto');
const Sentry = require('@sentry/node');

const signAccess = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES,
    algorithm: 'HS256',
    issuer: 'registration-platform-api',
    audience: 'registration-platform-client',
  });

const signRefresh = (payload) =>
  jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
    expiresIn: process.env.REFRESH_EXPIRES,
    algorithm: 'HS256',
    issuer: 'registration-platform-api',
    audience: 'registration-platform-client',
  });

const escape = (str) =>
  String(str).replace(/[&<>"']/g, (s) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s])
  );

exports.validatePassword = (password) => {
  const requirements = {
    minLength: password.length >= 12,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecial: /[!@#$%^&*(),.?":{}|<>]/.test(password),
  };

  const messages = [];
  if (!requirements.minLength) messages.push('be at least 12 characters long');
  if (!requirements.hasUpper)   messages.push('include an uppercase letter');
  if (!requirements.hasLower)   messages.push('include a lowercase letter');
  if (!requirements.hasNumber)  messages.push('include a number');
  if (!requirements.hasSpecial) messages.push('include a special character');

  return {
    isValid: Object.values(requirements).every(Boolean),
    message: messages.length ? `Password must ${messages.join(', ')}.` : '',
  };
};

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
exports.registerUser = async (req, res) => {
  const {
    first_name,
    last_name,
    email,
    phone_number,
    password,
    date_of_birth,
    emergency_contact_name,
    emergency_contact_phone,
    emergency_contact_relationship,
    emergency_contact_email,
    parent_consent,
  } = req.body;

  // 1. BASIC VALIDATION
  if (
    !first_name ||
    !last_name ||
    !email ||
    !password ||
    !date_of_birth ||
    !emergency_contact_name ||
    !emergency_contact_phone ||
    !emergency_contact_relationship ||
    !emergency_contact_email
  ) {
    return res.status(400).json({ message: 'All required fields must be filled.' });
  }

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ message: 'Invalid email format.' });
  }

  const pwCheck = exports.validatePassword(password);
  if (!pwCheck.isValid) {
    return res.status(400).json({ message: pwCheck.message });
  }

  if (!phone_number) {
    return res.status(400).json({ message: 'Phone number is required.' });
  }

  const cleanedPhone = phone_number.replace(/\D/g, '');
  if (!/^1?\d{10}$/.test(cleanedPhone)) {
    return res.status(400).json({ message: 'Invalid Canadian phone number.' });
  }

  if (!/^\S+@\S+\.\S+$/.test(emergency_contact_email)) {
    return res.status(400).json({ message: 'Invalid emergency contact email format.' });
  }
  

  const normalizedPhone =
    cleanedPhone.length === 10 ? `+1${cleanedPhone}` : `+${cleanedPhone}`;

  // Date-of-birth + consent
  const birthDate = new Date(date_of_birth);
  const today = new Date();
  if (isNaN(birthDate.getTime()) || birthDate > today) {
    return res.status(400).json({ message: 'Invalid date of birth.' });
  }

  const age = today.getFullYear() - birthDate.getFullYear();
  if (age < 18 && !parent_consent) {
    return res
      .status(400)
      .json({ message: 'Parent/Guardian consent is required for players under 18.' });
  }

  // Emergency contact phone
  const cleanedEC = emergency_contact_phone.replace(/\D/g, '');
  if (!/^1?\d{10}$/.test(cleanedEC)) {
    return res.status(400).json({ message: 'Invalid emergency contact phone.' });
  }

  const normalizedEC =
    cleanedEC.length === 10 ? `+1${cleanedEC}` : `+${cleanedEC}`;

  try {
    // 2. DUPLICATE EMAIL CHECK
    const existing = await User.findUserByEmail(email.toLowerCase().trim());
    if (existing) {
      return res.status(400).json({ message: 'Email is already in use.' });
    }

    // 3. CREATE USER
    const user = await User.createUser(
      first_name.trim(),
      last_name.trim(),
      email.toLowerCase().trim(),
      normalizedPhone,
      password, // model hashes internally
      date_of_birth,
      emergency_contact_name.trim(),
      normalizedEC,
      emergency_contact_relationship,
      emergency_contact_email,
      parent_consent
    );

    // 4. HASHED VERIFICATION TOKEN
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    await User.setVerificationToken(user.id, hashedToken);

    const backendUrl = process.env.BACKEND_URL || 'http://localhost:5000';
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const confirmUrl = `${backendUrl}/api/auth/verify/${rawToken}`;

    // 5. SEND VERIFICATION E-MAIL
    const message = `
      <div style="font-family: Arial, sans-serif; max-width:600px;margin:0 auto;padding:20px;">
        <h1 style="color:#2563eb;">Welcome!</h1>
        <p style="font-size:16px;line-height:1.6;color:#4b5563;">
          Thank you for signing up — we're thrilled to have you on board!
          To activate your account, please confirm your email address by clicking the button below.
        </p>
        <div style="text-align:center;margin:30px 0;">
          <a href="${confirmUrl}"
             style="background:#2563eb;color:#ffffff;padding:14px 28px;text-decoration:none;
                    border-radius:6px;font-weight:bold;display:inline-block;">
            Verify Email Address
          </a>
        </div>
        <p style="font-size:16px;line-height:1.6;color:#4b5563;">
          Verifying your email ensures you can:
          <ul style="font-size:14px; font-weight:bold; padding-left:28px; margin-top:18px; margin-bottom:18px; color:#1e293b;">
            <li style="margin-bottom:12px;">Secure your account and profile</li>
            <li style="margin-bottom:12px;">Register for upcoming season tryouts</li>
            <li>Access your player dashboard to view your tryout number and team status</li>
          </ul>
        </p>
        <p style="font-size:14px;color:#6b7280;margin-top:30px;">
          If you didn't create this account, you can safely ignore this message.
        </p>
        <p style="font-size:14px;color:#6b7280;">
          Welcome again — we look forward to seeing what you'll do next.
        </p>
        <p style="font-size:14px;color:#6b7280;">
          — The Club Team
        </p>
      </div>
    `;
    await sendEmail(user.email, 'Verify your account', message);

    // 6. RESPONSE
    res.status(201).json({
      id: user.id,
      email: user.email,
      message: 'Account created. Please check your email to verify.',
    });
  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Registration error');
    if (err.code === '23505') {
      return res.status(400).json({ message: 'Email is already in use.' });
    }
    res.status(500).json({ message: 'Server error during registration.' });
  }
};

// @desc    Login user & get token
// @route   POST /api/auth/login
// @access  Public
exports.loginUser = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Please fill in all fields.' });
  }

  try {
    const user = await User.findUserByEmail(email.toLowerCase().trim());
    const ok = user && await bcrypt.compare(password, user.password);
    if (!ok) {
      // unified response prevents account enumeration
      return res.status(400).json({ message: 'Invalid email or password.' });
    }
    
    if (!user.is_verified) {
      return res
        .status(403)
        .json({ message: 'Please verify your email before logging in.' });
    }

    const payload = {
      id: user.id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      is_admin: user.is_admin,
    };

    const accessToken = signAccess(payload);
    // NEW: bind refresh token to the user’s current token_version
    const refreshToken = signRefresh({
      id: user.id,
      ver: user.token_version, // <<—— important
    });

    res.cookie('refresh', refreshToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({ ...payload, token: accessToken });

  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Login error');
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Verify email link
// @route   GET /api/auth/verify/:rawToken
// @access  Public
exports.verifyEmail = async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  try {
    const hashed = crypto
      .createHash('sha256')
      .update(req.params.rawToken)
      .digest('hex');

    const user = await User.findOneByHashedToken(hashed);
    if (!user) {
      return res.redirect(`${frontendUrl}/login?error=Invalid or expired link`);
    }

    await User.verifyEmailToken(hashed);
    return res.redirect(`${frontendUrl}/email-confirmed`);
  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Email verification error');
    res.redirect(`${frontendUrl}/login?error=Server error`);
  }
};

exports.resendVerificationEmail = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const user = await User.findUserByEmail(email);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.is_verified) {
      return res.status(400).json({ message: 'User is already verified.' });
    }

    const now = new Date();
    const lastSent = user.last_verification_sent || new Date(0);
    const secondsSinceLast = (now - lastSent) / 1000;
    if (secondsSinceLast < 60) {
      return res.status(429).json({
        message: `Please wait ${Math.ceil(60 - secondsSinceLast)} seconds before resending.`,
        retryAfter: Math.ceil(60 - secondsSinceLast),
      });
    }

    // generate new verification token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    await User.setVerificationToken(user.id, hashedToken);

    const backendUrl = process.env.BACKEND_URL || 'http://localhost:5000';
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const confirmUrl = `${backendUrl}/api/auth/verify/${rawToken}`;

    const message = `
      <div style="font-family: Arial, sans-serif; max-width:600px;margin:0 auto;padding:20px;">
        <h1 style="color:#2563eb;">Welcome!</h1>
        <p style="font-size:16px;line-height:1.6;color:#4b5563;">
          Thank you for signing up — we're thrilled to have you on board!
          To activate your account, please confirm your email address by clicking the button below.
        </p>
        <div style="text-align:center;margin:30px 0;">
          <a href="${confirmUrl}"
             style="background:#2563eb;color:#ffffff;padding:14px 28px;text-decoration:none;
                    border-radius:6px;font-weight:bold;display:inline-block;">
            Verify Email Address
          </a>
        </div>
        <p style="font-size:16px;line-height:1.6;color:#4b5563;">
          Verifying your email ensures you can:
          <ul style="font-size:14px; font-weight:bold; padding-left:28px; margin-top:18px; margin-bottom:18px; color:#1e293b;">
            <li style="margin-bottom:12px;">Secure your account and profile</li>
            <li style="margin-bottom:12px;">Register for upcoming season tryouts</li>
            <li>Access your player dashboard to view your tryout number and team status</li>
          </ul>
        </p>
        <p style="font-size:14px;color:#6b7280;margin-top:30px;">
          If you didn't create this account, you can safely ignore this message.
        </p>
        <p style="font-size:14px;color:#6b7280;">
          Welcome again — we look forward to seeing what you'll do next.
        </p>
        <p style="font-size:14px;color:#6b7280;">
          — The Club Team
        </p>
      </div>
    `;
    await sendEmail(user.email, 'Verify your account', message);
    await User.updateLastVerificationSent(user.id);

    res.status(200).json({ message: 'Verification email resent successfully.' });
  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Resend verification error');
    res.status(500).json({ message: 'Server error. Could not resend verification email.' });
  }
};

exports.forgotPassword = async (req, res) => {
  const { email } = req.body;
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  try {
    const user = await User.findUserByEmail(email.toLowerCase().trim());
    if (!user) {
      return res.status(200).json({ message: 'If that email exists, a link has been sent.' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashed = crypto.createHash('sha256').update(rawToken).digest('hex');

    await pool.query(
      `UPDATE users
         SET reset_token = $1,
             reset_token_expires = NOW() + INTERVAL '1 hour',
             reset_token_used = FALSE
       WHERE id = $2`,
      [hashed, user.id]
    );

    const resetUrl = `${frontendUrl}/reset-password/${rawToken}`;
    const html = `
      <p>Hello ${escape(user.first_name)},</p>
      <p>Click <a href="${resetUrl}">here</a> to reset your password. The link is valid for 1 hour.</p>
      <p>If you didn't request this, please ignore this message.</p>
    `;
    await sendEmail(user.email, 'Reset your password', html);

    res.json({ message: 'Reset link sent if email exists.' });
  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Forgot password error');
    res.status(500).json({ message: 'Server error sending reset email.' });
  }
};

exports.resetPassword = async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  try {
    if (!token) {
      return res.status(400).json({ message: 'Missing token.' });
    }

    const pwCheck = exports.validatePassword(password);
    if (!pwCheck.isValid) {
      return res.status(400).json({ message: pwCheck.message });
    }

    const hashed = crypto.createHash('sha256').update(token).digest('hex');

    const { rows } = await pool.query(
      `SELECT id FROM users
         WHERE reset_token = $1
           AND reset_token_expires > NOW()
           AND reset_token_used = FALSE`,
      [hashed]
    );
    const user = rows[0];
    if (!user) {
      return res.status(400).json({ message: 'Link invalid or expired.' });
    }

    const hashPwd = await bcrypt.hash(password, 12);
    await pool.query(
      `UPDATE users
         SET password = $1,
             reset_token_used = TRUE,
             reset_token_expires = NOW()
       WHERE id = $2`,
      [hashPwd, user.id]
    );

    res.json({ message: 'Password reset successful. You may now log in.' });
  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Reset password error');
    res.status(500).json({ message: 'Reset failed. Link may be expired.' });
  }
};

// @desc    Refresh access token
// @route   POST /api/auth/refresh-token
// @access  Public
exports.refreshToken = async (req, res) => {
  const token = req.cookies.refresh;
  if (!token) {
    return res.status(401).json({ message: 'No refresh token.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET, {
      algorithms: ['HS256'],
    });
  } catch (err) {
    Sentry.captureException(err);
    res.clearCookie('refresh', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
    });
    return res.status(401).json({ message: 'Invalid or expired refresh token.' });
  }

  // Back-compat: old refreshes might not have "ver"
  const userId = decoded.id || decoded.sub;
  const presentedVer = typeof decoded.ver === 'number' ? decoded.ver : 0;

  try {
    // Atomically bump only if the version matches what the token presented
    const { rows, rowCount } = await pool.query(
      `UPDATE users
          SET token_version = token_version + 1
        WHERE id = $1
          AND token_version = $2
        RETURNING token_version, first_name, is_admin`,
      [userId, presentedVer]
    );

    if (rowCount === 0) {
      // Someone already rotated (or attacker using an old stolen token) → reuse
      res.clearCookie('refresh', {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
      });
      return res.status(401).json({ message: 'Session reuse detected. Please log in again.' });
    }

    const newVer = rows[0].token_version;

    // Issue new tokens
    const accessToken = signAccess({
      id: userId,
      first_name: rows[0].first_name,
      is_admin: rows[0].is_admin,
    });

    const newRefresh = signRefresh({
      id: userId,
      ver: newVer, // bind to incremented version
    });

    // Set new refresh cookie
    res.cookie('refresh', newRefresh, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({ token: accessToken });
  } catch (err) {
    Sentry.captureException(err);
    logger.error({ err }, 'Refresh-token route crashed');
    res.clearCookie('refresh', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
    });
    return res.status(500).json({ message: 'Server error during token refresh.' });
  }
};

exports.logout = async (req, res) => {
  try {
    const token = req.cookies.refresh;
    if (token) {
      const decoded = jwt.decode(token);
      const userId = decoded?.id || decoded?.sub;
      if (userId) {
        await pool.query(
          `UPDATE users SET token_version = token_version + 1 WHERE id = $1`,
          [userId]
        );
      }
    }
  } catch (err) {
    logger.warn({ err }, 'Logout bump failed (non-fatal)');
  } finally {
    res.clearCookie('refresh', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
    });
    return res.status(204).end();
  }
};
