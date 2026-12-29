# Dotis: Windows and dashboard integration

This release starts from the supplied latest zip.zip, retaining its layout, fonts, colors and existing features. In the admin Campaigns tab, selecting a row/name or pressing Enter now opens the existing full campaign report modal. The dashboard's sharing status and monthly bandwidth are bound to real server values rather than displaying sharing unconditionally. A new app-link page handles browser pairing and sign-in. The website preview remains the existing preview.

## Deployment (do not purge or reinitialize the database)

Deploy the API before releasing the new web or Windows app. Only backend/api.mjs changed among the EC2 runtime files in this release; the existing locale registry import, npm dependencies, DB path, Google client ID and mail configuration remain unchanged. The migration adds new tables without dropping old tables. Keep the backup and existing environment file.

1. Extract this ZIP. In Windows CMD, set SRC to the extracted folder that contains backend and public. Verify it first.

```bat
set "SRC=%USERPROFILE%\Downloads\Dotis-Web-App-Integration"
if exist "%SRC%\backend\api.mjs" (echo Found backend) else (echo Check folder path)
scp -i "%USERPROFILE%\Downloads\Dotis.pem" "%SRC%\backend\api.mjs" ubuntu@3.65.186.128:/home/ubuntu/api.mjs.app-new
ssh -i "%USERPROFILE%\Downloads\Dotis.pem" ubuntu@3.65.186.128
```

2. Only after all uploads succeeded and the Ubuntu prompt is shown, run this block. It verifies the staged file, stops the service, copies the SQLite database and WAL/SHM sidecars, installs the new code and restarts. On failure it exits the block rather than continuing.

```bash
sudo bash -euc '
test -s /home/ubuntu/api.mjs.app-new
node --input-type=module --check < /home/ubuntu/api.mjs.app-new
test -f /var/lib/dotis/dotis.sqlite
test -f /opt/dotis/public/user-dashboard/locale-registry.js
backup="/var/lib/dotis/backup-app-$(date +%Y%m%d-%H%M%S)"
mkdir -m 700 "$backup"
systemctl stop dotis-api
trap "systemctl start dotis-api" EXIT
cp -a /var/lib/dotis/dotis.sqlite "$backup/"
find /var/lib/dotis -maxdepth 1 -type f -name "dotis.sqlite-*" -exec cp -a -t "$backup" {} +
cp -a /opt/dotis/backend/api.mjs "$backup/"
install -o root -g dotis -m 640 /home/ubuntu/api.mjs.app-new /opt/dotis/backend/api.mjs
if ! systemctl start dotis-api || ! (sleep 3; systemctl is-active --quiet dotis-api); then
  cp -a "$backup/api.mjs" /opt/dotis/backend/api.mjs
  systemctl restart dotis-api
  echo "New service failed; previous code restored. Inspect logs."
  exit 1
fi
trap - EXIT
echo "Backup: $backup"
'
sudo systemctl status dotis-api --no-pager
sudo journalctl -u dotis-api -n 15 --no-pager
curl -i -X POST https://api.dotis.ai/api/state -H "Content-Type: application/json" -d '{}'
```

Expected: service active, unauthenticated state returns 401. If SCP times out, check the EC2 SSH inbound rule is restricted to your current public IPv4 /32. Do not open SSH to all IPs.

3. Deploy the latest web source to Amplify via the existing GitHub build (Node 24). Keep VITE_DOTIS_API_ORIGIN=https://api.dotis.ai. The included .amplify-hosting is the production-origin build; GitHub deployment rebuilds it. The app-link static files and server proxy changes must be deployed together.
4. Build the Windows source on Windows using its Build-Windows.cmd; launch publish\Dotis.exe. Do not replace the old download/preview with a signed installer until the installed app has passed Windows testing.

## Account registration and identity

The default keeps the original invitation requirement for new accounts. The Windows app can connect existing accounts immediately using browser approval. To make a new test account, sign into the admin dashboard, then in its browser developer console (same origin, as the authenticated administrator) use the existing invite endpoint:

```js
const r = await fetch('/api/invite', {method:'POST', headers:{'content-type':'application/json','x-dotis-panel':'admin'}, body:'{}'});
console.log(await r.json());
```

The returned one-time invitation expires after 15 minutes. Enter it in the Windows app create-account dialog. Treat it as private. No admin password or seed data is required in the app. If the client wants open self-registration for every installation, operator can set ALLOW_APP_SIGNUP=yes in /etc/dotis/backend.env and restart (only after rate-limit/abuse controls are reviewed); blank invitation then works. Leave it unset for invitation-only access.

After linking, click Your impact dashboard. The app uses a one-use 60-second handoff in a URL fragment (not the server URL/referrer), consumed by the same-origin web proxy and exchanged for the existing secure HttpOnly browser session. The backend stores hashes of credentials and app tokens. The app uses DPAPI CurrentUser for local secrets. A different active browser account is not silently switched; sign out and open the dashboard again. Replayed, expired, revoked or blocked device handoffs are denied. No dashboard identifier must be typed after the one-time link/setup.

## Exact bandwidth service contract (client-side dependency)

The Windows source includes SharingServiceBridge permission signals with DeviceId and Enabled. The real local sharing engine must be connected by the client, and its trusted usage backend must report measured results. The engine must stop immediately when permission is denied or communication fails, including under admin pause/revocation. A service without the app's identity cannot be guessed or connected to a random device.

The server-to-server endpoints are implemented and disabled until a **server-only** DOTIS_METERING_KEY (at least 32 high-entropy characters) is provisioned in the EC2 environment. Share it securely with the trusted provider backend, never with the Windows app or frontend. Keep ALLOW_TEST_USAGE unset in production. All provider requests use POST application/json, Authorization: Bearer <metering key>, HTTPS to https://api.dotis.ai. They are not exposed through the browser proxy.

| Endpoint | JSON body | Purpose |
|---|---|---|
| /api/provider-permission | {"device":"device ID"} | Return {"device":"...","enabled":true/false}. Stop on false or any error. |
| /api/provider-status | {"device":"...","sharing":true/false} | Report actual sharing start/stop and heartbeat. Send periodically (<120s), only true if actually running. |
| /api/provider-usage | {"device":"...","event":"unique persistent event ID","bytes":12345,"points":0,"occurredAt":"2026-12-29T09:00:00.000Z"} | Report a verified **delta**, not cumulative counters. Use actual UTC event time, current open UTC month, and agreed integer points. The example is illustrative, not a live event. |

Usage is accepted only for authorized, non-revoked, non-blocked devices with enabled consent, a current-month timestamp after the latest permission change, positive bytes (max 1 TB/event), and nonnegative integer points (max 1 million/event). Same device/event retries with identical values return duplicate without adding points; conflicting events fail. Monthly totals and accounting use the existing database allocation flow. Never send client-computed or fabricated points. Provider is responsible for authenticating its own telemetry, associating its device with the Dotis device ID, stable event IDs, and approved byte-to-point calculation. No assumption has been made about the client's proprietary bandwidth SDK or points rate.

**Need from the client:** the real sharing engine/SDK or its callable local service interface (start/stop/status and device identity mapping), its verified metering backend and points calculation rules. The implemented server API and permission bridge can accept that integration immediately once those components are connected. If the client prefers its own app authentication service, agree on a secure identity mapping rather than exposing the private identifier.

## Verification

Passed in a disposable database (no production mutations):
- Existing backend/test.mjs and backend/integration.mjs, including user/admin isolation, mail mocks and persistence.
- backend/app-integration.mjs --proxy: invitation signup, browser pairing, app credential isolation, app-to-browser session and cookie policy, expiry/replay, cross-account guard, admin pause, revocation and disconnect, metering authentication/consent, idempotent credit and restart persistence.
- backend/app-popup-test.mjs: campaign row routes to the existing full report modal, side panel initializer removed; JS syntax checks.
- npm run typecheck and Amplify production build.

A graphical browser could not launch in the execution environment (Chromium executable missing), so visual popup inspection and full live-browser QA remain to be done. Windows SDK/runtime is unavailable here, so the WPF source has not been built or executed on Windows. Before client release, verify first-time existing account link, invitation registration, reopening app and browser, automatic SSO, sign-out/revoke, offline/paused state, campaign popup desktop and mobile, and actual trusted usage with the client's real provider. No live point tests have been performed.
