# Dotis application

This source contains the Dotis public site, user and admin dashboards, Amplify build configuration, and the separate Node API backend.

## Hosting

- Amplify serves the website. Set `VITE_DOTIS_API_ORIGIN=https://api.dotis.ai` in the Amplify build environment.
- The API runs on the persistent EC2 instance behind Caddy on loopback port 8787. Keep its existing production database and `/etc/dotis/backend.env`.
- Keep `RESEND_API_KEY`, `DOTIS_FROM`, and `GOOGLE_CLIENT_ID` in the protected backend environment file. Never commit them or put them in Amplify.
- New databases start empty. This package has no user, campaign, charity, or contribution fixture importer.

## Local checks

Use Node 24 and npm:

```sh
npm ci
npm run typecheck
npm test
VITE_DOTIS_API_ORIGIN=http://127.0.0.1:18788 npm run build
node backend/integration.mjs
```

`Review.cmd` creates an empty local database and a local admin account. Create a user through the admin invite flow for review. The integration suite uses a temporary database and mocked mail, then removes its temporary data.

## Production data cleanup

The exact production cleanup is a separate, reviewable operation. Back up the database and backend first, stop `dotis-api`, run `node backend/purge-seeded-records.mjs` to inspect matches, then run it with `--apply` only after confirming the listed IDs and names are the fixture records. Do not run `api.mjs init` on the production database.
