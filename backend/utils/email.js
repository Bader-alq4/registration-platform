// utils/email.js
// require('dotenv').config(); // load env vars
const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

/**
 * sendEmail — sends an HTML email to a recipient via Resend
 */
const sendEmail = async (to, subject, html) => {
  return resend.emails.send({
    from: 'Registration Platform <noreply@example.com>', // Update this once your domain is verified
    to,
    subject,
    html,
  });
};

module.exports = sendEmail;
