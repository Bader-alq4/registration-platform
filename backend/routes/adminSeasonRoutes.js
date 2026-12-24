// routes/adminSeasonRoutes.js
const express = require('express');
const { body, validationResult } = require('express-validator');

const { protect, requireAdmin } = require('../middlewares/authMiddleware');
const { createSeason } = require('../controllers/seasonController');

const router = express.Router();

// POST /api/admin/seasons
router.post(
  '/',
  protect,
  requireAdmin,
  body('name').notEmpty().withMessage('Name is required'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  createSeason
);

module.exports = router;
