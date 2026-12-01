# Maurya Dhaba

Mobile-first green and white UI, with separate Svelte customer and counter applications.

## Hosted customer and counter apps

The customer menu and ordering app is at https://mauryadhaba.pages.dev/. The owner dashboard is at https://mauryadhaba.pages.dev/admin/. Both use Cloudflare Pages Functions and D1 on the same origin. The first owner account was created with a generated password stored locally in the ignored `.owner-credentials` file; change it after signing in. Confirm the seeded prices and availability before accepting real orders.

```powershell
node scripts/build-cloudflare.mjs
npx wrangler pages deploy dist/customer --project-name mauryadhaba --branch main
```

The printable customer QR is in `docs/customer-menu-qr.png`. Keep it pointed at the stable `pages.dev` domain or your eventual custom domain. Cloudflare production uses five-second owner polling for the open counter and Web Push for background order notifications. In the installed admin app, sign in, open Settings → Sound & notifications, and tap “इस फ़ोन पर चालू करें” once on each phone. Allow notifications in the phone prompt. The phone controls notification sound, vibration, Focus/Do Not Disturb, and lock-screen display; the 30-second in-app bell only runs while the counter is open. On iPhone, add the admin URL to the Home Screen before enabling notifications.

Push delivery uses the `push_subscriptions` D1 table and the Pages production secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (a `mailto:` address). Apply D1 migrations before deploying. Keep the private key secret and stable: replacing it requires each phone to subscribe again.

For a distinct locked-phone alert on Samsung, download `Maurya-Order-Bell.wav` from the admin Sound & notifications settings. Samsung Settings → Notifications → Advanced settings → Manage notification categories for each app enables per-app categories; under App notifications choose Maurya Dhaba Counter (or Chrome), open its notification category, and select the downloaded tone under Sound. If the tone is absent from the picker, move it to the phone's Notifications folder. Web Push cannot set a custom background sound itself, so this phone setting is required. The app's 30-second foreground ring remains separate.

## Run locally

```powershell
npm install
npm run dev
```

- Customer: http://localhost:5173
- Owner: http://localhost:5174
- API: http://127.0.0.1:3001

On the counter's first visit, choose your own username and a password of at least 10 characters. There is no default password. Local data is saved to the ignored `data/local.json`. The local demonstration mode supports actual persisted orders and real-time updates; it is not a production database.

```powershell
npm run build
npm test
```

## Implemented

- Clean welcome popup, bilingual menu, uniform read-only browse rows, category filters and search.
- Separate order mode with explicit portion selection. Quantity controls change only the selected portion; the cart keeps separate lines for each item and portion. Dine-in checkout, backend-confirmed orders, private tracking tokens and live status.
- Mobile-first counter dashboard, order queue, menu management, history, and settings with a persistent bottom navigation on phones.
- Owner setup/login, FIFO order queue, accept/reject/complete actions, 30-second foreground alerts, mute without rejecting, sound choices and preview.
- Menu item editing, portion prices, availability, image uploads compressed on device, order history, dining settings, password changes and common QR poster download.
- Server price calculation in integer paise, validation, idempotency, origin checks, rate limits, HttpOnly session cookies and password hashing.
- Separate customer/owner builds, manifests, app icons and cached offline customer menu. Offline orders are never submitted.

## Production configuration and limitations

For the standalone Node API, copy `.env.example` to `.env`. Set MongoDB URI, HTTPS customer URL, owner origin, a random setup key and `NODE_ENV=production`. Run it behind an HTTPS reverse proxy, serving each compiled frontend on its own origin and proxying `/api` and `/socket.io` to the API. Cloudflare deployment uses the separate Pages Functions/D1 adapter and does not need MongoDB.

The provided MongoDB adapter stores menu, owner, orders and settings. Its mutation queue and login sessions are single-process: run one API instance; restarts require owner login. A multi-instance production rollout needs a database-native order transaction/idempotency repository and shared sessions. MongoDB integration has not been exercised against a running database here. Backup, monitoring, restore procedures and HTTPS deployment remain deployment work.

All seeded prices are provisional. Missing prices are unavailable. Confirm prices and replace illustrative food photos with real restaurant photos before launch. The QR should be printed only after saving the final public HTTPS URL. No background push provider is configured. Custom audio lasts for the browser session; built-in sound preferences persist locally. Browser alerts require the counter to remain open and the owner to enable sound. No locked-screen or background ringtone reliability is claimed.

No Lighthouse score is claimed. Verify performance and accessibility on target devices before launch. A debug Android APK has not been built.

## Android preparation

`apps/owner/capacitor.config.ts` sets `com.mauryadhaba.counter`. From `apps/owner`, install `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, then run `npx cap add android`. Configure the frontend to use the deployed HTTPS API rather than relative development proxy URLs (including Socket.IO); a bundled Android app has no Vite proxy. Build the owner frontend from the repository root using `npm run build`, run `npx cap sync android` from `apps/owner`, then `npx cap open android`. In Android Studio, install the requested SDK, sync Gradle, choose **Build > Build App Bundle(s) / APK(s) > Build APK(s)**. Integrate native notification channels and a push registration backend before background notification use. Test foreground, background, screen lock, reconnection and battery restrictions on real Android hardware.

## Assets

The original decorative sunset dhaba was created with the built-in image generator. Its final prompt is in `docs/asset-prompt.txt`; the optimized image is `apps/customer/public/images/dhaba.webp` (copied into the owner app). Illustrative food images are from Unsplash, downloaded and compressed by `scripts/assets.mjs`. Brand font is self-hosted with a system serif fallback. Asset generation is not part of the build.
