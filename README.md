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

## Receiving bookings
Set `bookingEndpoint` to a URL that accepts a JSON POST (Google Apps Script web app, Formspree, Make, Zapier or your own API).
Until it is set, bookings are only stored in the client's own browser, so **you will not receive them**.

## Before going live
- Replace `https://example.com/` in `index.htm` (canonical, og:url, og:image, JSON-LD) with the real domain.
- Replace the placeholder QR, account details, prices and policy.
