# Deployment and operations

**For this Windows integration release, use APP-INTEGRATION.md instead of the historical deployment/fixture cleanup commands below. Do not rerun the seeded-record purge or reset the live database.**

## Website and API

Amplify serves the website and forwards supported same-origin `/api/*` requests to `VITE_DOTIS_API_ORIGIN`. Set that Amplify variable to `https://api.dotis.ai` and rebuild. The API stays on the persistent EC2 instance behind Caddy, listening on loopback port 8787.

The backend imports the shared language registry at `/opt/dotis/public/user-dashboard/locale-registry.js`. Deploy that one file alongside the backend files. Language dictionaries are served by Amplify and do not need to be copied to EC2.

Keep the existing `DB` path and `/etc/dotis/backend.env`. `RESEND_API_KEY`, `DOTIS_FROM`, and `GOOGLE_CLIENT_ID` belong only in that protected environment file. Leave `ALLOW_TEST_USAGE` unset in production. Do not run `api.mjs init` against the production database.

## Removing the previously inserted fixture records

The package no longer contains the fixture importer. For an existing EC2 database, upload these six files from Windows CMD (after extracting this ZIP into Downloads):

```bat
set "SRC=%USERPROFILE%\Downloads\Dotis-Dashboard-Review-Final"
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\backend\api.mjs" ubuntu@3.65.186.128:/home/ubuntu/api.mjs.new
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\backend\package.json" ubuntu@3.65.186.128:/home/ubuntu/package.json.new
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\backend\package-lock.json" ubuntu@3.65.186.128:/home/ubuntu/package-lock.json.new
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\backend\purge-seeded-records.mjs" ubuntu@3.65.186.128:/home/ubuntu/purge-seeded-records.mjs.new
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\backend\seeded-identifiers.json" ubuntu@3.65.186.128:/home/ubuntu/seeded-identifiers.json.new
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\public\user-dashboard\locale-registry.js" ubuntu@3.65.186.128:/home/ubuntu/locale-registry.js.new
```

Then SSH to EC2 and run this sequence. It stops the API, backs up the database and backend, installs the files, and installs the locked backend dependencies:

```sh
sudo systemctl stop dotis-api
BACKUP_DIR="/var/lib/dotis/backup-final-$(date +%Y%m%d-%H%M%S)"
sudo mkdir -p "$BACKUP_DIR"
sudo cp -a /var/lib/dotis/dotis.sqlite "$BACKUP_DIR/"
sudo find /var/lib/dotis -maxdepth 1 -type f -name 'dotis.sqlite-*' -exec cp -a -t "$BACKUP_DIR" {} +
sudo cp -a /opt/dotis/backend "$BACKUP_DIR/"
sudo install -o root -g dotis -m 640 /home/ubuntu/api.mjs.new /opt/dotis/backend/api.mjs
sudo install -o root -g dotis -m 640 /home/ubuntu/package.json.new /opt/dotis/backend/package.json
sudo install -o root -g dotis -m 640 /home/ubuntu/package-lock.json.new /opt/dotis/backend/package-lock.json
sudo install -o root -g dotis -m 640 /home/ubuntu/purge-seeded-records.mjs.new /opt/dotis/backend/purge-seeded-records.mjs
sudo install -o root -g dotis -m 640 /home/ubuntu/seeded-identifiers.json.new /opt/dotis/backend/seeded-identifiers.json
sudo install -d -o root -g dotis -m 755 /opt/dotis/public/user-dashboard
sudo install -o root -g dotis -m 644 /home/ubuntu/locale-registry.js.new /opt/dotis/public/user-dashboard/locale-registry.js
sudo rm -f /opt/dotis/backend/import.mjs /opt/dotis/backend/records.json
sudo rm -rf /opt/dotis/backend/fixtures
sudo sh -c 'cd /opt/dotis/backend && npm ci --omit=dev --ignore-scripts'
```

While the service is still stopped, first run the cleanup in dry-run mode and inspect all printed records:

```sh
sudo env DB=/var/lib/dotis/dotis.sqlite node /opt/dotis/backend/purge-seeded-records.mjs
```

The manifest names the 9 old fixture accounts and 21 charity/campaign records created by the importer, including the seeded running campaigns. It also removes their linked allocations, proofs, notices, choices, devices, reports, audit entries, and importer snapshot. Only after every listed name and ID is recognized as fixture data, apply the cleanup and restart the API:

```sh
sudo env DB=/var/lib/dotis/dotis.sqlite node /opt/dotis/backend/purge-seeded-records.mjs --apply
sudo systemctl start dotis-api
sudo systemctl status dotis-api --no-pager
sudo journalctl -u dotis-api -n 30 --no-pager
curl -i -X POST http://127.0.0.1:8787/api/state -H "Content-Type: application/json" -d '{}'
```

The final request should return `401 Sign in required`; that is the expected unauthenticated response. The script is idempotent: a later dry run should show no matching records. Keep the backup until both dashboards have been checked after restart.

If the dry-run lists a record that is not fixture data, do not run `--apply`.

## Language, timezone, and Google

English (US) and German are registered in `public/user-dashboard/locale-registry.js`; dictionaries are separate modules under `public/user-dashboard/locales/`. To add a language, add its registry entry and dictionary module. The settings API validates the registry and supported IANA timezones. Timezone is used when rendering dashboard timestamps and the date preview; month-end accounting remains on the server’s UTC boundary.

Google Connect needs a Google OAuth web client ID. Set `GOOGLE_CLIENT_ID` in the backend environment and allow `https://dotis.ai` as an authorized JavaScript origin in that OAuth client. The website stores only the verified Google account link after token verification. This is account linking, not app-to-browser SSO.

## App usage and points

Automatic sign-in from a linked Windows app is now implemented via one-use browser handoffs. The trusted provider API is implemented but disabled until the real sharing engine and provider-side metering are connected. See APP-INTEGRATION.md.

## Verification

Use Node 24 and npm. For a local integration run, the API is started on port 18788 and mail is mocked:

```sh
npm ci
npm run typecheck
npm test
VITE_DOTIS_API_ORIGIN=http://127.0.0.1:18788 npm run build
node backend/integration.mjs
```

The automated suite does not verify live Resend delivery, production EC2 cleanup, or Google OAuth configuration. Recovery email delivery was confirmed by the client in the prior live test. Real-device usage, database restore, monitoring, reverse-proxy rate limits, proof-file scanning, consent retention, and the native-app SSO flow need operational verification before making a broad production-readiness claim.
