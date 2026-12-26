# Dotis unified application source

This repository contains the Dotis landing site, user and admin dashboards, Amplify build configuration, same-origin API proxy, and the Node API backend.

## Hosting layout

- AWS Amplify builds and serves the web application. Set `VITE_DOTIS_API_ORIGIN` in the Amplify environment to `https://api.dotis.ai` before a production build.
- The API runs separately on a persistent server. Install `backend/api.mjs` and its related backend files there, keep the existing production database path, and restart the `dotis-api` service after updating the backend.
- Configure `RESEND_API_KEY` and `DOTIS_FROM` only in the backend service environment. Do not put them in Amplify, GitHub, this ZIP, or frontend code.
- The API database is persistent state. Do not run `backend/api.mjs init` against the production database and do not replace that database with the included initial records.

Email verification and identifier recovery send 6-digit codes through Resend. Recovery is available only for an account with a verified email. Codes expire after 10 minutes and allow up to five attempts. A successful recovery rotates the identifier and invalidates existing sessions. Account notification emails are sent only when the user has a verified email and has enabled email updates; in-app notices remain available independently.

## Local verification

Use Node 24 and npm:

```sh
npm ci
npm run typecheck
npm test
VITE_DOTIS_API_ORIGIN=http://127.0.0.1:18788 npm run build
node backend/integration.mjs
```

The integration test starts a temporary API and the built Amplify server. Resend is mocked, so it checks email request behavior without sending real mail. It removes its temporary database and test mail records when finished.

`Review.cmd` is for local review only. Do not use its review database or account as a production service. The package contains no populated environment file or credentials.
