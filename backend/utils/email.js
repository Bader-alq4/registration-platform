// utils/email.js
const { Resend } = require('resend');
const logger = require('./logger');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

/**
 * sendEmail — sends an HTML email via Resend, or logs it to the console
 * when RESEND_API_KEY isn't set (local dev without a Resend account).
 */
const sendEmail = async (to, subject, html) => {
  if (!resend) {
    logger.info({ to, subject, html }, '📧 RESEND_API_KEY not set — email logged instead of sent');
    return { id: null, logged: true };
  }

  return resend.emails.send({
    from: 'Registration Platform <noreply@example.com>', // Update this once your domain is verified
    to,
    subject,
    html,
  });
};

module.exports = sendEmail;
