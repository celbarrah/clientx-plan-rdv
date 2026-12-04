# clientx-plan-rdv · ClientX Plan 2027 (appointment landing page)

Landing page whose goal is a booked appointment, in two steps: (1) a 4-step brief on the home page (`#brief`: first name, last name, e-mail, phone, then company, acquisition and goals), (2) `rdv.html`, the booking calendar, pre-filled with the visitor's details. Then `merci-rdv.html`.

On the last brief step the lead (with all UTMs) is sent to the CRM inbound webhook (`WEBHOOK_URL`, set in `env.js`) and to `functions/api/notify.js` (`/api/notify`), which posts the brief to the team Google Chat space. The CRM is not called through its API: contact and opportunity are handled by the CRM workflow behind the webhook.

## Pages
- `index.html`: the landing page with the calendar (loads when the visitor scrolls near it, receives the ad parameters `utm_*`, `gclid`, `fbclid`).
- `merci-rdv.html`: thank-you page for the appointment. It counts the conversion once per browser.
- `_disabled/`: pages of the paid version (order page, brief, calendar page, payment thank-you). Nothing in it is published.

## Conversion
A finished booking = one Meta **Schedule** event and one Google `schedule` event, fired once per browser on `merci-rdv.html`. No Lead event.
The Meta, LinkedIn and Google (AW-18408309913) tags are written in the `<head>` of `index.html` and `merci-rdv.html`: keep `META_PIXEL_ID` and `GOOGLE_TAG_ID` empty on Cloudflare to avoid double loading. A Google Ads conversion label for appointments is still to be added on `merci-rdv.html`.
In the CRM, set the calendar's redirect after booking to `https://<your-domain>/merci-rdv.html?first_name={{contact.first_name}}` (use the CRM's own merge field). The page also opens by itself if the calendar widget announces a booking (message `booking-complete`).

## Deploy on Cloudflare Pages (not a Worker)
| Field | Value |
|---|---|
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | *(empty)* |

Variables (all optional, plain text): `META_PIXEL_ID`, `GTM_ID`, `GOOGLE_TAG_ID`, `WHATSAPP`, `SITE_URL`. No secret and no server function are needed. Empty variable = that tool is off. Variables are read at build time: "Retry deployment" after a change.

```
npm run build   # builds dist/
npm run dev     # builds, then serves dist/ on http://localhost:8788
```
