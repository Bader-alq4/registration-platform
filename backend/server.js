// server.js – single entry point for the API

// 1. Load environment variables from .env file only in development
if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

// 2. Validate all critical environment variables.
// RESEND_API_KEY and SENTRY_DSN are intentionally not required here: without
// RESEND_API_KEY, utils/email.js logs emails to the console instead of sending
// them; without SENTRY_DSN, Sentry simply stays disabled. Both are optional for
// local development.
[
  'DATABASE_URL',
  'JWT_SECRET',
  'REFRESH_TOKEN_SECRET',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'DEV_SECRET_KEY',
  'ADMIN_NOTICES_EMAIL'
].forEach((key) => {
  if (!process.env[key]) {
    throw new Error(`❌ Missing required env variable: ${key}`);
  }
});

const logger = require('./utils/logger');        // ← Structured logging with Pino
const Sentry = require('@sentry/node');        // ← Initialize Sentry as early as possible
const app = require('./app');                  // ← Your Express app (with routes & middleware)

/*──────────────────────── Force HTTPS in production ───────────────*/
// Redirect HTTP → HTTPS (must come before other middleware)
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) =>
    req.secure
      ? next()
      : res.redirect(301, `https://${req.headers.host}${req.url}`)
  );
}

/*──────────────────────── Process-level Error Guards ──────────────*/
// Catch unhandled promise rejections
process.on('unhandledRejection', async (err) => {
  logger.error({ err }, '💥 Unhandled Rejection');
  Sentry.captureException(err);
  await Sentry.flush(2000);
  shutdown();
});

// Catch uncaught exceptions (synchronous errors)
process.on('uncaughtException', async (err) => {
  logger.fatal({ err }, '💀 Uncaught Exception');
  Sentry.captureException(err);
  await Sentry.flush(2000);
  shutdown();
});

/*──────────────────────── Start server ─────────────────────────────*/
// Use the Render-provided PORT (10000 in production) or default to 5000 locally
const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () =>
  logger.info(`🚀  API listening on port ${PORT}`)
);

/*──────────────────────── Graceful Shutdown ───────────────────────*/
// Allows in-flight requests to complete before exiting
const shutdown = () => {
  logger.info('🛑 Gracefully shutting down...');
  server.close(() => {
    logger.info('✅ Server closed. Exiting.');
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown); // e.g. Kubernetes, Heroku dyno shutdown
process.on('SIGINT',  shutdown); // e.g. Ctrl+C in terminal
