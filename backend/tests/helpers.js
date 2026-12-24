// Shared helpers for the integration tests in this folder.

// Pulls just the "name=value" part out of a Set-Cookie header, dropping the
// attributes (Path, HttpOnly, etc.), so it can be sent back as a Cookie header.
function extractCookie(res, cookieName) {
  const setCookie = res.headers['set-cookie'] || [];
  const match = setCookie.find((c) => c.startsWith(`${cookieName}=`));
  if (!match) return null;
  return match.split(';')[0];
}

module.exports = { extractCookie };
