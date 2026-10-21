const express = require('express');
const axios = require('axios');
const app = express();

// In-memory storage for user profiles (temporary)
const userProfiles = new Map();

// Retrieve secrets from environment variables
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI;

function renderAuthPage({ success, message, deepLink }) {
  const title = success ? 'Google sign-in complete' : 'Google sign-in not completed';
  const safeDeepLink = deepLink
    ? deepLink.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    : null;
  const returnLink = safeDeepLink
    ? `<a class="button" href="${safeDeepLink}">Return to the game</a>`
    : '';
  const launchScript = deepLink
    ? `<script>window.setTimeout(() => { window.location.href = ${JSON.stringify(deepLink)}; }, 300);</script>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #101827; color: #f3f4f6; font: 16px system-ui, sans-serif; }
      main { box-sizing: border-box; width: min(90%, 440px); padding: 36px; border: 1px solid #344256; border-radius: 16px; background: #1b283a; text-align: center; }
      .icon { font-size: 42px; }
      p { color: #c4cedb; line-height: 1.6; }
      .button { display: inline-block; margin-top: 16px; padding: 12px 20px; border-radius: 8px; background: #4285f4; color: white; font-weight: 600; text-decoration: none; }
    </style>
  </head>
  <body>
    <main>
      <div class="icon" aria-hidden="true">${success ? '&#10003;' : '&#9888;'}</div>
      <h1>${title}</h1>
      <p>${message}</p>
      ${returnLink}
      ${success ? '<p>If the game does not open, use the button above or return to the game manually. Your sign-in is being sent to the game.</p>' : ''}
    </main>
    ${launchScript}
  </body>
</html>`;
}

// Health-check / landing page so Render sees a 200 on '/'
app.get('/', (req, res) => {
  res.send('✅ Google‑Auth server is running');
});

// OAuth callback (called by Google after login)
app.get('/auth/google/callback', async (req, res) => {
  const authCode = req.query.code;
  const state = req.query.state;
  const oauthError = req.query.error;

  if (oauthError) {
    return res
      .status(400)
      .set('Cache-Control', 'no-store')
      .send(renderAuthPage({
        success: false,
        message: 'Google sign-in was cancelled or denied. Return to the game and try again.',
      }));
  }

  if (
    typeof authCode !== 'string' ||
    typeof state !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(state)
  ) {
    return res
      .status(400)
      .set('Cache-Control', 'no-store')
      .send(renderAuthPage({
        success: false,
        message: 'The sign-in response was incomplete or invalid. Return to the game and try again.',
      }));
  }

  if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
    console.error('Google OAuth is missing CLIENT_ID, CLIENT_SECRET, or REDIRECT_URI.');
    return res
      .status(500)
      .set('Cache-Control', 'no-store')
      .send(renderAuthPage({
        success: false,
        message: 'Sign-in is temporarily unavailable. Please try again later.',
      }));
  }

  try {
    const tokenResponse = await axios.post(
      'https://oauth2.googleapis.com/token',
      new URLSearchParams({
        code: authCode,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const { access_token: accessToken } = tokenResponse.data;
    if (!accessToken) {
      throw new Error('Google token response did not contain an access token.');
    }

    const userResponse = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    userProfiles.set(state, userResponse.data);

    // Keep the Unity polling handoff as a fallback if the browser cannot open the game URL.
    const deepLink = `mygame://auth?state=${encodeURIComponent(state)}`;
    return res
      .set('Cache-Control', 'no-store')
      .send(renderAuthPage({
        success: true,
        message: 'Your Google account has been verified. You can return to the game now.',
        deepLink,
      }));
  } catch (error) {
    console.error('Error during authentication:', error.message);
    return res
      .status(500)
      .set('Cache-Control', 'no-store')
      .send(renderAuthPage({
        success: false,
        message: 'Google could not complete sign-in. Return to the game and try again.',
      }));
  }
});

// Endpoint for Unity to retrieve the profile data by state
app.get('/getProfile', (req, res) => {
  const state = req.query.state;
  const profile = typeof state === 'string' ? userProfiles.get(state) : undefined;

  if (profile) {
    userProfiles.delete(state);
    return res.set('Cache-Control', 'no-store').json(profile);
  }

  return res.status(404).send('Profile not found.');
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => {
  console.log(`Google-Auth server is running on port ${PORT}`);
});
