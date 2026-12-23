/* Nails Done by Ayegee · booking notifications sender (Vercel function, POST /api/push)

   Who calls it: only the Google Apps Script, right after a booking is saved
   (or when Ayegee taps "Send test"). It proves itself with PUSH_SECRET.

   What it does: sends one encrypted Web Push message to each of Ayegee's devices
   and reports which device subscriptions no longer exist, so the Sheet can drop them.

   Environment variables (Vercel > Settings > Environment Variables):
     VAPID_PRIVATE_KEY  private half of the push key pair
     PUSH_SECRET        shared secret, same value as the Apps Script property
   The public key below is public by design (browsers need it to subscribe). */
const crypto = require("crypto");
// web-push v4 is published as an ES module only, so it's loaded with import(), not require()
let webpushModule;
const loadWebPush = () => (webpushModule ||= import("web-push"));

const VAPID_PUBLIC_KEY = "BITy6tiivrijumzRm3B6wNuzLAKMdGIwWMZJpDHqDwg8R9K0OmYMphoQg_bQe5gObwPhyzQp8DnmtEcIK0L1Xt4";
const VAPID_SUBJECT = "https://nailsdonebyayegee.vercel.app";
const MAX_DEVICES = 20;

const sameSecret = (a, b) => {
  const ha = crypto.createHash("sha256").update(String(a || "")).digest();
  const hb = crypto.createHash("sha256").update(String(b || "")).digest();
  return crypto.timingSafeEqual(ha, hb);
};
const clip = (s, n) => String(s == null ? "" : s).slice(0, n);

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "method_not_allowed" });

  const { PUSH_SECRET, VAPID_PRIVATE_KEY } = process.env;
  if (!PUSH_SECRET || !VAPID_PRIVATE_KEY) return res.status(500).json({ ok: false, error: "not_configured" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (_) { body = null; } }
  if (!body || !sameSecret(body.secret, PUSH_SECRET)) return res.status(401).json({ ok: false, error: "unauthorized" });

  const subs = (Array.isArray(body.subscriptions) ? body.subscriptions : []).slice(0, MAX_DEVICES);
  const n = body.notification || {};
  const payload = JSON.stringify({
    title: clip(n.title || "New booking", 120),
    body: clip(n.body, 300),
    url: clip(n.url || "/admin", 200),
    tag: clip(n.tag || "booking", 60)
  });

  const webpush = await loadWebPush();
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const results = await Promise.all(subs.map(async (sub) => {
    const endpoint = sub && sub.endpoint;
    try {
      await webpush.sendNotification(sub, payload, { TTL: 86400, urgency: "high" });
      return { endpoint, ok: true };
    } catch (err) {
      const code = err && err.statusCode;
      // 404/410: the device unsubscribed or the app was removed. Safe to forget it.
      return { endpoint, ok: false, gone: code === 404 || code === 410, status: code || 0 };
    }
  }));

  return res.status(200).json({ ok: true, sent: results.filter((r) => r.ok).length, results });
};
