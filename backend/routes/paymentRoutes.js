// const express = require('express');
// const router = express.Router();
// const { protect } = require('../middlewares/authMiddleware');
// const {
//   createCheckoutSession,
//   handleStripeWebhook
// } = require('../controllers/paymentController');

// // For Stripe to POST to this URL
// router.post('/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);

// router.post('/checkout', protect, createCheckoutSession);

// module.exports = router;
