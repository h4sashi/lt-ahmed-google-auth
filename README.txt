Cold State Google authentication backend

This replaces the profile-only Google adapter in lt-ahmed-google-auth. The original deployed entry point remains sever.js and npm start. Google ID tokens are verified by signature, issuer, audience, authorized party, expiry and per-flow nonce, then passed once to the originating Unity client. PlayFab independently verifies the Google ID token using a configured OpenID Connect connection. No PlayFab secret, shared account password, payment API or currency mutation is used by this service.

Setup
1. Use Node 24.x (see .node-version and package.json) and npm ci. Set CLIENT_ID, CLIENT_SECRET and REDIRECT_URI to the existing Google web OAuth application credentials. Keep secrets in Render environment configuration; never commit an .env file.
2. Register https://lt-ahmed-1jc5.onrender.com/auth/google/callback as an authorized Google redirect URI. REDIRECT_URI must match exactly.
3. In the same PlayFab title as Unity, create/reuse the OpenID connection google-cold-state with that same Google CLIENT_ID, client secret, and Google's discovery URL https://accounts.google.com/.well-known/openid-configuration. Use the fields in playfab-openid-connection.example.json through a trusted admin tool. IgnoreNonce is true on this PlayFab connection because the backend, which initiated the OAuth flow, verifies its own random nonce. This does not disable backend nonce checking. PlayFab still verifies signature, issuer, audience and token validity. Do not rename/recreate an existing connection that already has player links.
4. Set PLAYFAB_GOOGLE_CONNECTION_ID=google-cold-state in Render. The Unity client pins this same identifier. No PlayFab title secret belongs in Unity or this backend.
5. Coordinate a new backend deployment and game build. Old /getProfile clients receive HTTP 410 and must update. The new client cannot use the old profile-only backend. Email login remains independent.

Protocol
POST /auth/google/start {challenge: base64url(SHA256(clientVerifier))} creates a five-minute flow and returns {state,authorizationUrl}.
GET /auth/google/authorize?state=... binds a Secure/HttpOnly/SameSite=Lax browser cookie and redirects to Google with server-generated state, nonce and PKCE.
GET /auth/google/callback validates the recorded flow and browser cookie before exchanging the one-use code and verifying Google's ID token. The page and deep link contain no token, password or verifier.
POST /auth/google/poll {state,verifier} returns pending, failed, or a verified Google ID token and pinned connection ID. Completion may be consumed once and expires after at most two minutes.
POST /auth/google/cancel {state,verifier} optionally cancels the matching flow. Unity clears its verifier immediately when cancelling; server expiration handles abandoned flows.
GET /getProfile is intentionally retired. Profile email/name must never authenticate a PlayFab account.

Account behavior
Unity first uses LoginWithOpenIdConnect with CreateAccount=false. If no link exists, the player chooses either existing-account email/password authentication followed by LinkOpenIdConnect with ForceLink=false, or explicit new-account creation. Email equality does not link accounts. A conflict never moves another player's Google identity. Usernames, wallet state and other ownership data remain on the existing PlayFab ID.
Legacy shared-password Google accounts require email password recovery and a private password before linking. A client-side hash guard blocks the old shared credential in the updated game; it does not revoke credentials or sessions in old builds. The title owner must coordinate recovery/rotation and retire affected old clients before commerce release. Never use knowledge of the legacy password as proof of ownership. Do not automatically merge duplicate accounts or transfer balances.
New Google-only accounts can sign in through Google. Adding email/password to a Google-only or device guest account is a separate authenticated credential-enrolment flow; creating a new email account is not a link.

Operations and verification
Render: use npm ci as the build command and npm start (or node sever.js) as the start command. The repository pins Node 24.x because the current JWT dependency chain uses SlowBuffer, which is unavailable in Node 26. If NODE_VERSION is set in the Render environment, remove it or set it to 24; that setting takes precedence over .node-version and package.json. Redeploy after pushing these changes and confirm the build log selects Node 24.x.
Startup diagnostics: the service reports the names of missing or invalid environment variables in Render logs, without printing their values. The public status endpoint remains limited to service and ready. A configured status only checks environment syntax; Google and PlayFab credentials are verified during a real sign-in. A local checkout without a .env file is intentionally unavailable until the four required environment variables are supplied. Fix any listed variable on the same Render service serving the Unity backend URL and redeploy.
Request diagnostics: auth requests log [GoogleAuth], method, fixed route, HTTP status and elapsed time when the response finishes. Queries, bodies, headers and credential values are omitted. A start request rejected with HTTP 503 also logs the exact invalid environment variable names and validation guidance, at most once per minute. Health checks are not logged. No request logs appear until this version is deployed; an empty log view on older versions does not mean Unity sent no request.
npm test runs offline route and real RSA/JWT verification tests; no Google account, payment or live PlayFab title is contacted. The Unity GoogleAccountValidation fixture separately verifies actual SDK request types, explicit signup, recovery, linking conflicts, stale callbacks and stable account IDs.
Transient OAuth handoffs are bounded in memory. Use a single backend instance; restarting interrupts sign-in safely and players retry. Multiple instances require shared expiring flow/rate-limit storage before scaling. These transient records are not purchase/order persistence.
The website must use this same Google OIDC relationship when its authentication is implemented. Do not mix native Google-provider links, another OpenID connection ID, or email-only matching. The store currently remains a separate unauthenticated demonstration checkout; this backend change does not implement store sessions or purchase delivery.

References
https://developers.google.com/identity/openid-connect/openid-connect
https://learn.microsoft.com/en-us/rest/api/playfab/client/authentication/login-with-openid-connect?view=playfab-rest
https://learn.microsoft.com/en-us/rest/api/playfab/client/account-management/link-openid-connect?view=playfab-rest
https://learn.microsoft.com/en-us/rest/api/playfab/admin/authentication/create-openid-connection?view=playfab-rest
