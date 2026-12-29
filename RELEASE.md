# Dotis dashboard review release

This release addresses the client’s dashboard feedback in the website and API source:

- User dashboard responsive navigation and campaign cards have mobile layout fixes.
- The admin dashboard refreshes server state while open, so new submissions appear without a manual reload.
- Notification preferences, saved items, language, timezone, email verification, and reporting-month data are backed by the API and covered by integration checks.
- Terms and privacy routes are present and use the landing page brand header.
- Rejected charities are blocked from campaign submission; rejected status is rendered once; audit reasons are stored in their own field.
- Homepage charity country validation rejects regions and preserves the submitted country.
- Campaigns without an uploaded cover no longer receive a cause-matched stock image.
- The bundled fixture importer, fixture records, and fictional proof files are removed. The API no longer has an import command.
- The older public campaign renderer no longer infers stock photos from a campaign name; it shows only an uploaded campaign cover.
- `backend/purge-seeded-records.mjs` provides an exact dry-run and apply cleanup for the previously inserted fixture records on EC2.

This source does not itself alter the live EC2 SQLite database. Run the documented backup, dry-run, and apply steps after deploying the backend. Google Connect needs a configured web OAuth client ID. Native-app session recognition and real point ingestion need the app team’s signed identity/usage contract; the public dashboard must not infer a user from an identifier or trust unsigned usage claims.

Validation passed locally: `npm run typecheck`, `npm test`, production build, and `backend/integration.mjs` (verified-email recovery, mocked notification delivery/opt-out, restart persistence, SSR proxy/session separation, and fixture purge). The production EC2 database cleanup must still be run from the included dry-run/apply sequence. The client previously confirmed recovery email delivery in the live test; local tests mock mail. Google OAuth configuration and native-app SSO/point ingestion still need their external credentials/contracts.
