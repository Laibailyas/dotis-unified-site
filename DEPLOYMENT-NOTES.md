# Dotis unified site deployment

## What is in this package

- `/` serves the supplied landing page.
- `/dashboard` serves the user dashboard.
- `/admin` serves the admin dashboard.
- `/#dashboard` and `/#signup` redirect to `/dashboard`.
- `/#admin` redirects to `/admin`.

No subdomain is used for either dashboard. The existing dashboard files and their assets are kept intact in the two `public/` folders.

## AWS Amplify setup

This is an SSR app because the landing page submits charity applications through a server function. Use an Amplify app connected to this source repository and the included `amplify.yml`. The prior static ZIP upload method cannot run that server function.

1. Push this project to a Git repository.
2. In AWS Amplify, create a new app from that repository in `eu-central-1`, and select the deployment branch.
3. Keep the build settings from `amplify.yml`. It uses Node.js 24, `npm ci`, `npm run build`, and `.amplify-hosting` as the build output.
4. Add the four server-side environment variables below in the Amplify app settings before testing the charity form.
5. Open the Amplify preview URL and test `/`, `/dashboard`, `/admin`, the landing-page links, and charity submission delivery.
6. After the preview is approved, move `dotis.ai` from the existing User Dashboard app to this unified app. Set the domain mapping to the `main` branch with an empty subdomain prefix so the landing page stays at `dotis.ai`.
7. Once the unified routes are confirmed on `dotis.ai`, remove the old `admin.dotis.ai` association if it is no longer required.

Do not remove the current domain associations until the Amplify preview has passed review. Domain cutover changes which app serves the live domain. The existing Route 53 hosted zone and its nameservers should remain in place.

## Charity submission email settings

Set these as server-side Amplify environment variables. Do not commit real values into the repository.

- `LOVABLE_API_KEY`
- `RESEND_API_KEY`
- `DOTIS_SUBMISSION_TO` — inbox that receives charity applications
- `DOTIS_SUBMISSION_FROM` — sender address verified with the email provider

The sample file `.env.example` lists the variable names. The form now shows an error if delivery is not configured, rather than displaying a false success message.

## Production readiness limitation

The dashboard pages are the supplied front-end review builds. Their content is demo data. The admin login is front-end demo authentication and does not secure admin access on the server. The user and admin pages must not be treated as production data systems until server-side authentication, authorization, and live API/database connections are implemented. This package does not change any AWS resources or deploy the site.

There is also a copy and hosting mismatch to review before the public launch. The landing page FAQ says Dotis is self-hosted with no Amazon, while this deployment plan uses AWS Amplify. I have kept the supplied wording unchanged for review. The hosting approach and that client-facing claim need to agree before switching the live domain.
