# Dotis unified website

This project combines the supplied Dotis landing page with the latest user and admin dashboard review builds.

## Routes

- `/` — Dotis landing page
- `/dashboard` — user dashboard
- `/admin` — admin dashboard
- `/#dashboard` and `/#signup` — redirect to `/dashboard`
- `/#admin` — redirect to `/admin`

The dashboard HTML files and their assets are kept in `public/user-dashboard/` and `public/admin-dashboard/`. The route pages display them full-screen while retaining their existing layouts and behavior.

## Build and hosting

The project is configured for AWS Amplify Hosting with Nitro SSR and Node.js 24. The build output is `.amplify-hosting/`. Follow [DEPLOYMENT-NOTES.md](DEPLOYMENT-NOTES.md) for the setup and domain cutover order.

Run locally with Node.js 24 or newer:

```sh
npm ci
npm run dev
```

Create the Amplify deployment build with:

```sh
npm run build
```

## Review and production status

The dashboard files are the current front-end review builds. Their displayed data is demo data, and the admin sign-in is front-end demo authentication. It does not protect an administrator account on the server. Do not expose `/admin` as a production admin portal until server-side authentication, authorization, and live data access are connected.

Charity submissions on the landing page require the server-side environment variables shown in `.env.example`. The form reports an error when email delivery is not configured, instead of claiming that a submission was sent.
