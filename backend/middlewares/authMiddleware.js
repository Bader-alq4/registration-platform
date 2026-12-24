const jwt = require('jsonwebtoken');
const User = require('../models/user');
const Sentry = require('@sentry/node');

// Middleware to protect routes (verify token)
const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Not authorized. Token missing.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'registration-platform-api',
      audience: 'registration-platform-client'
    });
    
    const user = await User.findUserById(decoded.id);
    if (!user) {
      return res.status(401).json({ message: 'User not found.' });
    }

    req.user = {
      id: user.id,
      is_admin: user.is_admin,
      email: user.email,
    };

    next();

  } catch (err) {
    Sentry.captureException(err);
    console.error('❌ Token verification failed:', err.message);
    return res.status(401).json({ message: 'Not authorized. Invalid token.' });
  }
};

// Middleware for admin-only access
const requireAdmin = (req, res, next) => {
  if (!req.user?.is_admin) {
    return res.status(403).json({ message: 'Admin access only.' });
  }
  next();
};

// Middleware for developer key access
const requireDevKey = (req, res, next) => {
  const apiKey = req.headers['x-dev-key'];
  const expectedKey = process.env.DEV_SECRET_KEY;

  if (!apiKey || apiKey !== expectedKey) {
    return res.status(403).json({ message: 'Access denied — developer only' });
  }
  next();
};

module.exports = {
  protect,
  requireAdmin,
  requireDevKey,
};