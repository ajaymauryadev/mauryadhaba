# Maurya Dhaba

Mobile-first green and white UI, with separate Svelte customer and counter applications.

## Public menu on Cloudflare Pages

The Cloudflare Pages deployment serves the customer menu in browse-only mode. It uses the seeded dishes in `packages/shared/menu.ts`; online ordering, owner management, and live prices require a separately hosted API and database. Confirm the sample prices and availability at the counter before printing the QR poster.

```powershell
$env:VITE_MENU_ONLY='1'
npm run build
npx wrangler pages deploy dist/customer --project-name mauryadhaba --branch main
```

The printable customer QR poster is in `docs/customer-menu-qr.png` after the production URL is set. Keep the QR pointed at the stable `pages.dev` domain or your eventual custom domain.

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

Copy `.env.example` to `.env`. Set MongoDB URI, HTTPS customer URL, owner origin, a random setup key and `NODE_ENV=production`. Run the API behind an HTTPS reverse proxy, serving each compiled frontend on its own origin and proxying `/api` and `/socket.io` to the API. Adjust the development-only counter/customer links in `App.svelte` to deployed addresses. Never use a sleeping backend for immediate order alerts.

The provided MongoDB adapter stores menu, owner, orders and settings. Its mutation queue and login sessions are single-process: run one API instance; restarts require owner login. A multi-instance production rollout needs a database-native order transaction/idempotency repository and shared sessions. MongoDB integration has not been exercised against a running database here. Backup, monitoring, restore procedures and HTTPS deployment remain deployment work.

All seeded prices are provisional. Missing prices are unavailable. Confirm prices and replace illustrative food photos with real restaurant photos before launch. The QR should be printed only after saving the final public HTTPS URL. No background push provider is configured. Custom audio lasts for the browser session; built-in sound preferences persist locally. Browser alerts require the counter to remain open and the owner to enable sound. No locked-screen or background ringtone reliability is claimed.

No Lighthouse score is claimed. Verify performance and accessibility on target devices before launch. A debug Android APK has not been built.

## Android preparation

`apps/owner/capacitor.config.ts` sets `com.mauryadhaba.counter`. From `apps/owner`, install `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, then run `npx cap add android`. Configure the frontend to use the deployed HTTPS API rather than relative development proxy URLs (including Socket.IO); a bundled Android app has no Vite proxy. Build the owner frontend from the repository root using `npm run build`, run `npx cap sync android` from `apps/owner`, then `npx cap open android`. In Android Studio, install the requested SDK, sync Gradle, choose **Build > Build App Bundle(s) / APK(s) > Build APK(s)**. Integrate native notification channels and a push registration backend before background notification use. Test foreground, background, screen lock, reconnection and battery restrictions on real Android hardware.

## Assets

The original decorative sunset dhaba was created with the built-in image generator. Its final prompt is in `docs/asset-prompt.txt`; the optimized image is `apps/customer/public/images/dhaba.webp` (copied into the owner app). Illustrative food images are from Unsplash, downloaded and compressed by `scripts/assets.mjs`. Brand font is self-hosted with a system serif fallback. Asset generation is not part of the build.
