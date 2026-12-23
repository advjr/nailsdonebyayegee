# Nails Done by Ayegee · Booking page

One-page booking link. Static site, no build step. Open `index.htm` in a browser or upload the folder to any host.

## Files
- `index.htm`: page markup
- `css/styles.css`: all styling (mobile-first)
- `js/config.js`: **the only file you need for everyday changes**
- `js/app.js`: booking flow logic
- `images/`: logo, illustration, payment QR, share image

## Everyday changes (`js/config.js`)
| What | Setting |
|---|---|
| Your payment QR | Replace `images/payment-qr.png` (keep the name) or change `payment.qrImage` |
| GCash name/number | `payment.accountName`, `payment.accountNumber` |
| Deposit % of the total order (now 40) | `payment.reservationPercent` |
| QR time limit | `payment.windowMinutes` (default 5) |
| Booking policy popup | `policy.items` |
| Services and prices (tabs) | `categories` |
| Add-ons (label + amount used for totals) | `addons` |
| Suggested time buttons under the time field | `suggestedTimes` |
| Same-day notice for the free time picker | `minNoticeHours` |
| Days off / closed weekdays | `blockedDates`, `closedWeekdays` |
| Facebook, phone, WhatsApp (footer and after booking) | `contact.facebook`, `contact.phone`, `contact.whatsapp` |
| Big photo behind the booking card | `backgroundImage` (landscape, about 1920px wide) |
| Service thumbnails | add `image: "images/your-photo.jpg"` to a service |

## Receiving bookings (Google Sheet) and the /admin dashboard
- Every booking is saved as a row in the **Bookings** tab of the "DataBase" Google Sheet, through the Apps Script in `apps-script/Code.gs`.
- Ayegee's dashboard is at `/admin` (`admin/index.htm`): see bookings by day, the ones waiting for a deposit check, search, change status (Pending, Confirmed, Done, Cancelled, No-show) and keep private notes. Changes write straight to the Sheet.
- `bookingEndpoint` in `js/config.js` must be the Apps Script web app URL (ends in `/exec`). Until it is set, bookings are only stored in the client's own browser, so **you will not receive them**.

### Install the dashboard as an app
`/admin` is an installable web app (`admin/manifest.webmanifest`, `admin/sw.js`, icons `images/admin-app-icon-*.png`).
The **Install app** button uses one-tap install on Chrome, Edge and Android, and shows device steps on iPhone/iPad (Add to Home Screen), Mac Safari (Add to Dock), Samsung Internet and Firefox.
Installed, it opens in its own window. App shortcuts: Today, and Pending (`/admin?view=pending`).
The service worker never caches booking data; it only keeps the dashboard files so the app opens quickly.

### Booking alerts (push notifications)
Every new booking sends a notification to each device where Ayegee tapped the bell and allowed notifications.
- Flow: booking saved by Apps Script, which calls `api/push.js` (Vercel function), which sends an encrypted Web Push to each device in the Sheet's **Devices** tab.
- iPhone/iPad: alerts only work in the installed home-screen app (iOS 16.4+). Android and computers work in the browser or the installed app.
- Tapping an alert opens that booking's day in the dashboard. A failed alert never stops a booking from saving.
- Keys: the public key is in `js/config.js` (`pushPublicKey`) and `api/push.js`. The private key and `PUSH_SECRET` are in the git-ignored `.env.push.local`.
  - Vercel > Settings > Environment Variables: `VAPID_PRIVATE_KEY`, `PUSH_SECRET`
  - Apps Script > Script Properties: `PUSH_SECRET` (same value)
- To stop alerts on a device: bell > Turn off, or delete its row in the Devices tab.

### Admin password
The password is **not** in this repo or on the website. It is stored in the Apps Script project:
Sheet > Extensions > Apps Script > Project Settings > Script Properties > `ADMIN_PASSWORD`.
- To change it, edit that value. Every signed-in device is signed out.
- 5 wrong tries pause sign-in for 15 minutes. A session lasts 30 days on a device, or until "Sign out".

### Updating the script later
Paste the new `Code.gs`, save, then Deploy > Manage deployments > edit (pencil) > Version: **New version** > Deploy.
This keeps the same `/exec` URL. A brand-new deployment would give a new URL that `config.js` would need.

### Keep the Sheet private
Sheet sharing must be **Restricted** (only Ayegee and the owner). Anyone who can edit the Sheet can read every client's details and the script settings.

## Before going live
- Replace `https://example.com/` in `index.htm` (canonical, og:url, og:image, JSON-LD) with the real domain.
- Replace the placeholder QR, account details, prices and policy.
