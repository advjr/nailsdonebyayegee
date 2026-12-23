/* =========================================================
   NAILS DONE BY AYEGEE · BOOKING SETTINGS
   Edit this file to change services, prices, hours,
   the booking policy and the payment QR. No other file
   needs to change for day-to-day updates.
   ========================================================= */

window.BOOKING_CONFIG = {
  businessName: "Nails Done by Ayegee",
  currency: "₱",

  /* ---------- Payment ---------- */
  payment: {
    method: "GCash",                    // shown to the client, e.g. "GCash" or "Maya"
    qrImage: "images/gcash-payment-qr.png",
    accountName: "AY***E D.",
    accountNumber: "0956 805 ••••",
    reservationPercent: 40,             // deposit = this % of the order total; the rest is paid after the service
    windowMinutes: 5                    // how long the QR stays open
  },

  /* ---------- Schedule ---------- */
  maxGuests: 4,               // most people in one booking
  daysAhead: 60,              // how far ahead clients can book
  suggestedTimes: ["10:00", "12:00", "14:00", "16:00", "18:00"],   // quick picks under the time field (24h). Clients can still pick any time.
  minNoticeHours: 3,          // same-day bookings must be at least this many hours ahead
  closedWeekdays: [],         // 0 = Sun, 1 = Mon ... 6 = Sat. e.g. [1] closes Mondays
  blockedDates: [             // full days off, "YYYY-MM-DD"
    "2026-12-25",
    "2027-01-01"
  ],

  /* ---------- Services ----------
     Main services are grouped into tabs. A client picks ONE main service.
     price: number shown as ₱.   from: true shows "from ₱...".
     Optional  image: "images/your-photo.jpg"  replaces the brand tile. */
  categories: [
    {
      id: "gel", name: "Gel Polish",
      items: [
        { id: "basic-gel",   name: "Basic Gel Polish",      price: 350, note: "Solid colour, glossy finish" },
        { id: "french-gel",  name: "French Tip Gel Polish", price: 450, note: "Classic, deep or V-tips" },
        { id: "cateye-gel",  name: "Cat Eye Gel Polish",    price: 450, note: "Magnetic shimmer finish" },
        { id: "chrome-gel",  name: "Chrome Gel Polish",     price: 499, note: "Mirror or glazed finish" },
        { id: "art-gel",     name: "Simple Nail Art",       price: 599, from: true, note: "Gel polish with simple designs" }
      ]
    },
    {
      id: "ext", name: "Extensions",
      items: [
        { id: "softgel",        name: "Soft Gel Extensions",       price: 750, note: "Solid colour" },
        { id: "builder",        name: "Builder Gel Extensions",    price: 850, note: "Solid colour" },
        { id: "softgel-french", name: "Soft Gel + French Tips",    price: 850, note: "Extensions with french tips" },
        { id: "builder-french", name: "Builder Gel + French Tips", price: 950, note: "Builder gel with french tips" }
      ]
    },
    {
      id: "removal", name: "Removal",
      items: [
        { id: "remove-own",   name: "Removal of Own Work",               price: 150, note: "Sets done by Ayegee" },
        { id: "remove-other", name: "Removal of Other Nail Tech's Work", price: 200, note: "Sets done elsewhere" }
      ]
    }
  ],

  /* ---------- Add-ons (optional, clients can pick several) ----------
     price  is the label shown to clients, exactly as written.
     amount is the number used for the order total and the reservation fee.
            Use the lowest price for ranges; per-nail items count as 10 nails.
     hideFor: hide this group when that main tab is chosen. */
  addons: [
    {
      group: "Nail design",
      items: [
        { id: "a-french",   name: "French Tips",             price: "₱20 / nail", amount: 200 },
        { id: "a-glitter",  name: "Glitter / Shimmer",       price: "₱50", amount: 50 },
        { id: "a-simple",   name: "Simple Nail Art",         price: "₱30-₱60", amount: 30 },
        { id: "a-cateye",   name: "Cat Eye Design",          price: "₱20 / nail or ₱200 / set", amount: 200 },
        { id: "a-chrome",   name: "Chrome / Glazed Effect",  price: "₱100", amount: 100 },
        { id: "a-ombre",    name: "Ombre Design",            price: "₱120", amount: 120 },
        { id: "a-aura",     name: "Aura Design",             price: "₱120", amount: 120 },
        { id: "a-marble",   name: "Marble Design",           price: "₱120", amount: 120 },
        { id: "a-detailed", name: "Detailed Nail Art",       price: "₱100-₱150", amount: 100 },
        { id: "a-3d",       name: "3D Nail Art",             price: "₱150-₱200", amount: 150 },
        { id: "a-rhine",    name: "Rhinestones / Crystals",  price: "₱50+", amount: 50 },
        { id: "a-charms",   name: "Charms / Accessories",    price: "₱50-₱120", amount: 50 },
        { id: "a-encap",    name: "Encapsulated Design",     price: "₱150-₱200", amount: 150 },
        { id: "a-hand",     name: "Hand-painted Characters", price: "₱150+", amount: 150 }
      ]
    },
    {
      group: "Extras",
      items: [
        { id: "x-length", name: "Extra Length",     price: "₱100-₱200", amount: 100 },
        { id: "x-shape",  name: "Custom Shape",     price: "₱50", amount: 50 },
        { id: "x-repair", name: "Extension Repair", price: "₱70+", amount: 70 }
      ]
    },
    {
      group: "Remove my old set first",
      hideFor: "removal",
      items: [
        { id: "r-own",   name: "Removal of Own Work",               price: "₱150", amount: 150 },
        { id: "r-other", name: "Removal of Other Nail Tech's Work", price: "₱200", amount: 200 }
      ]
    }
  ],
  priceNote: "Prices may vary depending on nail length, design complexity, and materials used.",

  /* ---------- Booking policy ---------- */
  policy: {
    title: "Booking policy 💅",
    intro: "To secure your appointment, a 40% booking fee of the total service price is required upon booking. Please take note of the following:",
    items: [
      "A 40% down payment is required to reserve your preferred date and time.",
      "The remaining 60% balance will be paid after the service.",
      "Your appointment is only confirmed once the booking fee has been received.",
      "Booking fees are non-refundable for cancellations or no-shows.",
      "Rescheduling is allowed up to a maximum of 2 times only. Please inform us in advance if you need to move your appointment."
    ],
    outro: "This policy helps us manage appointments fairly and avoid last-minute cancellations. Thank you for your understanding and continued support! 💗",
    signoff: "Love, Nails done by Ayegee 💅",
    agreeLabel: "I have read and agree to the booking policy"
  },

  /* ---------- Where bookings are sent ----------
     The Google Apps Script web app URL (ends in /exec).
     New bookings are saved to the Google Sheet, and the /admin
     dashboard reads from the same URL. This URL is safe to be public:
     it never returns customer data without the admin sign-in.
     Leave empty to keep bookings in the browser only (testing). */
  bookingEndpoint: "https://script.google.com/macros/s/AKfycbxJMzQzpQnRx6ZFBgEvHyOrlxgPNDX7nGM4Wk1_029_5qzhTvAVl7SzeeBkStOC0hNQ/exec",

  /* Public key for booking notifications on Ayegee's devices. Public by design;
     the private half is only in Vercel's environment variables. */
  pushPublicKey: "BITy6tiivrijumzRm3B6wNuzLAKMdGIwWMZJpDHqDwg8R9K0OmYMphoQg_bQe5gObwPhyzQp8DnmtEcIK0L1Xt4",

  /* ---------- Contact (top bar, footer and after booking) ---------- */
  contact: {
    facebook: "https://www.facebook.com/profile.php?id=61595328487731",
    phone: "0956 805 5398",
    whatsapp: "0956 805 5398",   // WhatsApp number (opens a WhatsApp chat)
    instagram: ""    // optional, e.g. "https://instagram.com/yourhandle"
  },

  /* ---------- Photos ----------
     backgroundImage: the big picture behind the booking card.
     Swap for a real photo of your studio or nail work (landscape, 1920px wide).
     Each main service can also have its own thumbnail (see Services). */
  backgroundImage: "images/booking-backdrop.jpg"
};
