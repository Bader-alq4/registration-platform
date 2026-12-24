const FRONTEND_URL = process.env.FRONTEND_URL;

const escapeHtml = str =>
  String(str).replace(/[&<>"']/g, s =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[s])
  );

const getTryoutConfirmationEmail = (firstName, paymentMethod, tryoutNumber) => {
  firstName = escapeHtml(firstName);
  tryoutNumber = escapeHtml(tryoutNumber);

  let message;

  if (paymentMethod === 'cash') {
    message = `
      <div style="font-family: Arial, sans-serif; max-width:600px; margin:0 auto; padding:20px;">
        <h2 style="color:#2563eb;">You're Registered for Tryouts!</h2>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          Thank you for registering for tryouts with us.
        </p>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          <strong>Tryout Number:</strong> #${tryoutNumber}
        </p>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          Please bring <strong>$15 cash</strong> with you to check-in on the day of the tryout.
        </p>
        <p style="font-size:14px; color:#6b7280; margin-top:30px;">
          We look forward to seeing you there!
        </p>
        <p style="font-size:14px; color:#6b7280;">
          – The Club Team
        </p>
      </div>
    `;
  } else {
    message = `
      <div style="font-family: Arial, sans-serif; max-width:600px; margin:0 auto; padding:20px;">
        <h2 style="color:#2563eb;">You're All Set!</h2>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          Thank you! Your payment and registration have been successfully received.
        </p>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          <strong>Tryout Number:</strong> #${tryoutNumber}
        </p>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          You’re officially confirmed for the upcoming tryout. Please arrive on time, dressed appropriately, and ready to compete. If asked, simply show this email as proof of registration.
        </p>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          This number will be used to identify you during evaluations, so keep it handy.
        </p>
        <p style="font-size:16px; line-height:1.6; color:#4b5563;">
          We’re excited to see what you bring to the court — and who knows, you might just be the next standout to rise up. Good luck!
        </p>
        <p style="font-size:14px; color:#6b7280; margin-top:30px;">
          – The Club Team
        </p>
      </div>
    `;
  }
  
  return {
    subject: 'Your Tryout Registration Confirmation',
    html: `
      <h2>Hi ${firstName},</h2>
      ${message}
    `
  };
};

const getResultEmail = (firstName, result) => {
  firstName = escapeHtml(firstName);
  result = escapeHtml(result);

  const selected = result === 'selected';

  const message = `
  <div style="font-family: Arial, sans-serif; max-width:600px; margin:0 auto; padding:20px;">
    <h1 style="color:#2563eb;">
      ${selected ? 'You Made the Team!' : 'Thank You for Trying Out'}
    </h1>

    <p style="font-size:16px; line-height:1.6; color:#4b5563;">
      ${
        selected
          ? `Congratulations! You've been selected to join the team.`
          : `Thank you for participating in our tryouts — we truly appreciate your effort and commitment.`
      }
    </p>

    <p style="font-size:16px; line-height:1.6; color:#4b5563;">
      ${
        selected
          ? `We were impressed with your effort, attitude, and performance throughout the tryout process.
             You can now view your official status, tryout number, and TeamSnap link by logging into your dashboard.`
          : `Unfortunately, you were not selected for the team this season. Please know that this decision was not easy,
             and we encourage you to keep training and improving. We hope to see you back at future tryouts.`
      }
    </p>

    <p style="font-size:16px; line-height:1.6; color:#4b5563;">
      ${
        selected
          ? `We’re excited to have you on board — welcome to the team!`
          : `Stay motivated — your next opportunity is just around the corner.`
      }
    </p>

    <div style="text-align:center; margin:30px 0;">
      <a href="${FRONTEND_URL}/dashboard"
         style="background:#2563eb; color:#ffffff; padding:14px 28px; text-decoration:none;
                border-radius:6px; font-weight:bold; display:inline-block;">
        Go to Your Dashboard
      </a>
    </div>

    <p style="font-size:14px; color:#6b7280;">
      If you have any questions, feel free to contact us at info@example.com.
    </p>
    <p style="font-size:14px; color:#6b7280;">
      — The Club Team
    </p>
  </div>
`;

  return {
    subject: selected
      ? 'You’ve been selected!'
      : 'Thank you for trying out',

    html: `
      <div style="font-family: Arial, sans-serif; font-size: 16px; color: #333; line-height: 1.6; padding: 20px;">
        <p>Hi ${firstName},</p>
        <p>${message}</p>
        <p style="margin-top: 30px;">– The Club Team</p>
      </div>
    `
  };
};

module.exports = { getTryoutConfirmationEmail, getResultEmail };