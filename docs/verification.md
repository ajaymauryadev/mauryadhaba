# Local verification

- `npm run build`: Svelte + TypeScript checks and both production bundles pass; no Svelte errors or warnings.
- `npm test`: 4 tests pass, including an isolated server integration test for authentication, saved order totals, idempotent retries, stale totals, unavailable items, owner events after persistence, private tracking, status transitions and logout revocation.
- Browser: welcome dismissal, portion selection, persistent cart, checkout and successful saved-order confirmation verified. On an isolated test server, the counter received the order live; accepting it changed the customer's screen to “We’re cooking for you!” without refresh. Owner sign-in, menu list, editor and settings/QR rendering checked.
- Customer confirmation screen checked for document overflow at actual viewport widths 320, 360, 375, 390, 412, 430, 768, 1024 and 1440: none. Menu visually inspected at mobile and desktop sizes. This is not a full device/browser accessibility audit.
- Customer production JS: 44.63 kB gzip; CSS: 8.16 kB gzip (Vite build report). These are bundle measurements, not a Lighthouse score or measured network transfer on a phone.
- MongoDB, deployment, background push and Android APK/device behavior remain unverified. See README for operational limits and configuration.
