# Deployment notes

## Runtime layout

Amplify hosts the web application and forwards supported same-origin `/api/*` requests to the API origin compiled from `VITE_DOTIS_API_ORIGIN`. Set that Amplify environment variable to `https://api.dotis.ai` and rebuild the `main` branch. It is a public URL, not a secret.

The API is a separate Node 24 service. Keep it on the persistent EC2 instance behind Caddy, listening on loopback port 8787. When updating it, replace the backend source files, preserve `/etc/dotis/backend.env` and the existing database file, then restart `dotis-api`. Do not run `node backend/api.mjs init` on the production database. Do not copy `records.json` over production data. Use a SQLite online backup before making schema or backend changes.

The backend environment needs `DB` set to its existing absolute production path, `RESEND_API_KEY`, and `DOTIS_FROM` (for example `Dotis <noreply@notify.dotis.ai>`). Keep these values in the protected service environment file, not in Amplify, GitHub, or the ZIP. The source contains no API key, populated `.env` file, PEM key, or database. Leave `ALLOW_TEST_USAGE` unset; the `/api/usage` route is deliberately disabled unless explicitly enabled for isolated tests.

## Record references

Charity submission references use `CS-###`, charity records use `CH-###`, campaign application references use `CA-###`, and campaign records use `CP-###`. On API startup, the backend normalizes legacy long IDs and mismatched application/entity prefixes and updates the database references in one transaction. Pending and in-review submissions use their application reference as the primary ID. Approved records use their entity ID and retain the original application reference. Rejected applications keep their CS-### or CA-### application reference, while rejected or paused approved records keep their CH-### or CP-### entity reference. Keep a verified SQLite backup before deploying this API version. Each prefix has 1,000 available three-digit references (`001` through `999` plus `000`); the API returns an error if a prefix is exhausted rather than reusing an existing reference.

## Email behavior

Email verification and identifier recovery use Resend. Identifier recovery works only for a user with a previously verified email. Its 6-digit code expires after 10 minutes, permits up to five attempts, and returns the new identifier only after a successful confirmation. Recovery also rotates the identifier and invalidates active sessions. The response to an unknown email does not disclose whether an account matched.

Account notification email is queued only when the user has a verified email and has enabled email updates. In-app notices are still recorded regardless of email preferences. The worker retries transient Resend errors with backoff and stops after eight failures. Permanent rejection or a user opting out cancels the queued notification.

The repository integration test mocks Resend. It verifies the recovery code flow and notification opt-in/opt-out behavior, but does not make a live email request. After deploying the updated API, perform one real verification/recovery email test and one notification email test using an authorized mailbox. The existing Resend key stays on the backend; it is not needed in this source package.

## Verification commands

With Node 24 installed:

```sh
npm ci
npm run typecheck
npm test
VITE_DOTIS_API_ORIGIN=http://127.0.0.1:18788 npm run build
node backend/integration.mjs
```

Build the production Amplify artifact with `VITE_DOTIS_API_ORIGIN=https://api.dotis.ai`. Check the API through the HTTPS domain after deployment; the raw Node service should remain private on loopback. Do not use the local `Review.cmd` database as a production service.

## Remaining production controls

This package does not provision or verify AWS resources. Before treating the whole donation product as production-ready, verify database backup and restore, reverse-proxy per-client rate limits, monitoring/alerting, access-control behavior in the live domain, consent and retention rules, proof-file scanning, and the trusted source of real device usage. The app is single-instance SQLite; do not run multiple API instances against the same file. Real usage ingestion remains disabled by default.
