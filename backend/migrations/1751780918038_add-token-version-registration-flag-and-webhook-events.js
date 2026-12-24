/** @param { import('node-pg-migrate').MigrationBuilder } pgm */
exports.up = pgm => {
  // Refresh-token rotation needs a per-user version counter
  // (see authController.refreshToken / authController.logout).
  pgm.addColumn('users', {
    token_version: { type: 'integer', notNull: true, default: 0 },
  });

  // Admins toggle registration open/closed per season
  // (see adminRoutes.js PATCH /api/admin/seasons/:id/registration).
  pgm.addColumn('seasons', {
    is_registration_open: { type: 'boolean', notNull: true, default: false },
  });

  // Stripe webhook idempotency guard
  // (see paymentController.handleStripeWebhook).
  pgm.createTable('webhook_events', {
    event_id: { type: 'text', primaryKey: true },
    event_type: { type: 'text', notNull: true },
    received_at: { type: 'timestamp', default: pgm.func('now()') },
    processed_at: { type: 'timestamp' },
    notes: { type: 'text' },
  });

  // Guards against the same Stripe PaymentIntent being recorded twice
  // (NULL stripe_payment_intent on cash registrations is unaffected —
  // Postgres never treats two NULLs as a duplicate under UNIQUE).
  pgm.addConstraint('tryouts', 'unique_stripe_payment_intent', {
    unique: ['stripe_payment_intent'],
  });
};

exports.down = pgm => {
  pgm.dropConstraint('tryouts', 'unique_stripe_payment_intent');
  pgm.dropTable('webhook_events');
  pgm.dropColumn('seasons', 'is_registration_open');
  pgm.dropColumn('users', 'token_version');
};
