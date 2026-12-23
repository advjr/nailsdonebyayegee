/**
 * @OnlyCurrentDoc
 * Limits this script's access to this one spreadsheet, not all of the owner's files.
 */

/* =========================================================
   NAILS DONE BY AYEGEE · BOOKINGS API
   Google Apps Script, bound to the "DataBase" Google Sheet
   (Extensions > Apps Script). Deploy as a Web app:
     Execute as: Me    Who has access: Anyone

   What it does
   - The booking site (/) sends each new booking here. It becomes one row.
   - The dashboard (/admin) signs in, reads bookings and changes status.

   Security
   - The admin password is NOT in this file or on the website.
     It lives in Project Settings > Script Properties > ADMIN_PASSWORD,
     which only the Sheet's owner and editors can see.
   - Signing in returns a signed session token (30 days). Changing
     ADMIN_PASSWORD signs every device out.
   - After 5 wrong passwords, sign-in is locked for 15 minutes.
   - Customer data is only returned to a signed-in dashboard.

   First time: run setup() once from the editor (it builds the
   Bookings tab and creates TOKEN_SECRET).
   ========================================================= */

const TZ = 'Asia/Manila';
const SHEET_NAME = 'Bookings';
const HEADERS = [
  'Reference', 'Booked At', 'Appointment Date', 'Time', 'Name', 'Phone',
  'Guests', 'Services', 'Add-ons', 'Total', 'Deposit', 'Balance',
  'Payment Method', 'Payment Ref', 'Client Notes', 'Status', 'Admin Notes', 'Updated At'
];
const NUMBER_COLS = ['Guests', 'Total', 'Deposit', 'Balance'];
const STATUSES = ['Pending', 'Confirmed', 'Done', 'Cancelled', 'No-show'];

const SESSION_DAYS = 30;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const MAX_BOOKINGS_PER_10_MIN = 30;

/* ---------------- One-time setup (run from the editor) ---------------- */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);

  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    const first = ss.getSheets()[0];
    sh = (first && first.getLastRow() === 0) ? first.setName(SHEET_NAME) : ss.insertSheet(SHEET_NAME, 0);
  }

  sh.getRange(1, 1, 1, HEADERS.length)
    .setValues([HEADERS])
    .setFontWeight('bold')
    .setBackground('#F1DCDC');
  sh.setFrozenRows(1);

  // Text columns stay text (keeps leading zeros in phones, stops dates turning into numbers)
  const rows = sh.getMaxRows() - 1;
  HEADERS.forEach((h, i) => {
    sh.getRange(2, i + 1, rows, 1).setNumberFormat(NUMBER_COLS.indexOf(h) > -1 ? '#,##0' : '@');
  });
  sh.getRange(2, HEADERS.indexOf('Status') + 1, rows, 1).setDataValidation(statusRule_());
  sh.getRange(2, HEADERS.indexOf('Services') + 1, rows, 2).setWrap(true);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) {
    props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }
  if (!props.getProperty('ADMIN_PASSWORD')) {
    Logger.log('WARNING: add ADMIN_PASSWORD in Project Settings > Script Properties, or nobody can sign in.');
  }
  Logger.log('Setup complete. Tab "' + SHEET_NAME + '" is ready.');
}

/* ---------------- Web app entry points ---------------- */
function doGet() {
  return json_({ ok: true, service: 'Nails Done by Ayegee bookings' });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  const action = body.action || (body.reference ? 'book' : '');
  try {
    switch (action) {
      case 'book':   return json_(addBooking_(body));
      case 'login':  return json_(login_(body));
      case 'list':   requireAuth_(body); return json_(listBookings_(body));
      case 'update': requireAuth_(body); return json_(updateBooking_(body));
      default:       return json_({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    if (err && err.code) return json_({ ok: false, error: err.code });
    console.error(err);
    return json_({ ok: false, error: 'server_error' });
  }
}

/* ---------------- Public: new booking from the site ---------------- */
function addBooking_(b) {
  // Simple flood guard: at most N bookings per 10-minute window
  const cache = CacheService.getScriptCache();
  const bucket = 'book_' + Math.floor(Date.now() / 600000);
  const n = Number(cache.get(bucket) || 0);
  if (n >= MAX_BOOKINGS_PER_10_MIN) fail_('busy');
  cache.put(bucket, String(n + 1), 660);

  const date = str_(b.date, 10);
  const time = str_(b.time, 5);
  const name = str_(b.name, 80);
  const phone = str_(b.phone, 30);
  const people = Array.isArray(b.people) ? b.people.slice(0, 10) : [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || !name || !phone || !people.length) {
    fail_('invalid_booking');
  }

  const multi = people.length > 1;
  const tag = (i) => (multi ? 'P' + (i + 1) + ': ' : '');
  const services = people.map((p, i) => tag(i) + str_(p && p.service, 80)).join('\n');
  const addons = people.map((p, i) => {
    const list = (p && Array.isArray(p.addons) ? p.addons : []).slice(0, 30)
      .map((a) => str_(a && a.name, 60)).filter(Boolean).join(', ');
    return list ? tag(i) + list : '';
  }).filter(Boolean).join('\n');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const c = cols_(sh);
    let ref = str_(b.reference, 20);
    if (!/^ND-\d{6}-[A-Z0-9]{4}$/.test(ref)) ref = newRef_();
    const existing = findRow_(sh, c, ref);
    if (existing) {
      // Same booking sent twice (e.g. a retry after a slow connection): don't add it again
      const row = sh.getRange(existing, 1, 1, sh.getLastColumn()).getValues()[0];
      if (String(row[c['Name'] - 1]) === safe_(name) &&cellDate_(row[c['Appointment Date'] - 1]) === date) {
        return { ok: true, reference: ref };
      }
      ref = newRef_();
    }

    const values = {
      'Reference': ref,
      'Booked At': now_(),
      'Appointment Date': date,
      'Time': time,
      'Name': name,
      'Phone': phone,
      'Guests': people.length,
      'Services': services,
      'Add-ons': addons,
      'Total': num_(b.estimatedTotal),
      'Deposit': num_(b.reservationFee),
      'Balance': num_(b.balanceAfterService),
      'Payment Method': str_(b.paymentMethod, 30),
      'Payment Ref': str_(b.paymentReference, 60),
      'Client Notes': str_(b.notes, 1000),
      'Status': 'Pending',
      'Admin Notes': '',
      'Updated At': now_()
    };

    const width = sh.getLastColumn();
    const header = sh.getRange(1, 1, 1, width).getValues()[0];
    const out = header.map((h) => (h in values ? safe_(values[h]) : ''));
    const formats = header.map((h) => (NUMBER_COLS.indexOf(h) > -1 ? '#,##0' : '@'));

    const rowNum = sh.getLastRow() + 1;
    if (rowNum > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 200);
    const range = sh.getRange(rowNum, 1, 1, width);
    range.setNumberFormats([formats]);
    range.setValues([out]);
    sh.getRange(rowNum, c['Status']).setDataValidation(statusRule_());
    return { ok: true, reference: ref };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Admin: sign in ---------------- */
function login_(b) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('login_fails') || 0);
  if (fails >= MAX_FAILED_LOGINS) fail_('locked');

  const pw = String(PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD') || '').trim();
  if (!pw) fail_('not_configured');

  // Ignore stray spaces (phone keyboards often add one after a word)
  if (!safeEqual_(String(b.password || '').trim(), pw)) {
    cache.put('login_fails', String(fails + 1), LOCK_MINUTES * 60);
    Utilities.sleep(1200);
    fail_(fails + 1 >= MAX_FAILED_LOGINS ? 'locked' : 'wrong_password');
  }
  cache.remove('login_fails');
  const exp = Date.now() + SESSION_DAYS * 86400000;
  return { ok: true, token: exp + '.' + sign_(String(exp)), expires: exp };
}

function requireAuth_(b) {
  const t = String(b.token || '');
  const dot = t.indexOf('.');
  if (dot < 1) fail_('unauthorized');
  const exp = t.slice(0, dot);
  if (!/^\d{13}$/.test(exp) || Number(exp) < Date.now()) fail_('unauthorized');
  if (!safeEqual_(t.slice(dot + 1), sign_(exp))) fail_('unauthorized');
}

function sign_(payload) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('TOKEN_SECRET');
  const pw = props.getProperty('ADMIN_PASSWORD');
  if (!secret || !pw) fail_('not_configured');
  const sig = Utilities.computeHmacSha256Signature(payload, secret + '|' + pw);
  return Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

/* ---------------- Admin: read ---------------- */
function listBookings_(b) {
  const sh = sheet_();
  const all = readAll_(sh);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  const counts = {};
  let pendingCount = 0;
  all.forEach((r) => {
    if (r.date >= today && r.status !== 'Cancelled') counts[r.date] = (counts[r.date] || 0) + 1;
    if (r.date >= today && r.status === 'Pending') pendingCount++;
  });

  let items;
  if (b.view === 'pending') {
    items = all.filter((r) => r.status === 'Pending' && r.date >= today);
  } else if (b.view === 'search') {
    const q = str_(b.q, 60).toLowerCase();
    items = q.length < 2 ? [] : all.filter((r) =>
      (r.reference + ' ' + r.name + ' ' + r.phone + ' ' + r.paymentRef).toLowerCase().indexOf(q) > -1
    ).slice(-60);
  } else {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date) : today;
    items = all.filter((r) => r.date === date);
  }
  items.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  return { ok: true, today: today, counts: counts, pendingCount: pendingCount, bookings: items };
}

/* ---------------- Admin: update status / notes ---------------- */
function updateBooking_(b) {
  const ref = str_(b.reference, 20);
  if (!ref) fail_('not_found');
  if (b.status !== undefined && STATUSES.indexOf(b.status) === -1) fail_('invalid_status');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const c = cols_(sh);
    const row = findRow_(sh, c, ref);
    if (!row) fail_('not_found');
    if (b.status !== undefined) sh.getRange(row, c['Status']).setValue(b.status);
    if (b.adminNotes !== undefined && c['Admin Notes']) {
      sh.getRange(row, c['Admin Notes']).setNumberFormat('@').setValue(safe_(str_(b.adminNotes, 1000)));
    }
    if (c['Updated At']) sh.getRange(row, c['Updated At']).setNumberFormat('@').setValue(now_());
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const values = sh.getRange(row, 1, 1, header.length).getValues()[0];
    return { ok: true, booking: toObj_(header, values) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Sheet helpers ---------------- */
function sheet_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sh) fail_('not_configured');
  return sh;
}

// Column numbers by header name, so reordering columns in the Sheet doesn't break anything
function cols_(sh) {
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const c = {};
  header.forEach((h, i) => { c[String(h).trim()] = i + 1; });
  if (!c['Reference'] || !c['Status']) fail_('not_configured');
  return c;
}

function findRow_(sh, c, ref) {
  if (sh.getLastRow() < 2) return 0;
  const hit = sh.getRange(2, c['Reference'], sh.getLastRow() - 1, 1)
    .createTextFinder(ref).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}

function readAll_(sh) {
  const data = sh.getDataRange().getValues();
  const header = data.shift() || [];
  return data.map((row) => toObj_(header, row)).filter((r) => r.reference);
}

function toObj_(header, row) {
  const v = {};
  header.forEach((h, i) => { v[String(h).trim()] = row[i]; });
  return {
    reference: String(v['Reference'] || '').trim(),
    bookedAt: cellText_(v['Booked At']),
    date: cellDate_(v['Appointment Date']),
    time: cellTime_(v['Time']),
    name: String(v['Name'] || ''),
    phone: String(v['Phone'] || ''),
    guests: Number(v['Guests']) || 1,
    services: String(v['Services'] || ''),
    addons: String(v['Add-ons'] || ''),
    total: Number(v['Total']) || 0,
    deposit: Number(v['Deposit']) || 0,
    balance: Number(v['Balance']) || 0,
    paymentMethod: String(v['Payment Method'] || ''),
    paymentRef: String(v['Payment Ref'] || ''),
    clientNotes: String(v['Client Notes'] || ''),
    status: STATUSES.indexOf(String(v['Status'])) > -1 ? String(v['Status']) : 'Pending',
    adminNotes: String(v['Admin Notes'] || ''),
    updatedAt: cellText_(v['Updated At'])
  };
}

function cellDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v || '').trim().slice(0, 10);
}
function cellTime_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  const m = String(v || '').trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}
function cellText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm');
  return String(v || '');
}

function statusRule_() {
  return SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build();
}

/* ---------------- Small utilities ---------------- */
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function fail_(code) {
  const e = new Error(code);
  e.code = code;
  throw e;
}
function str_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}
function num_(v) {
  const n = Math.round(Number(v));
  return isFinite(n) && n >= 0 && n < 1000000 ? n : 0;
}
// A cell starting with "=" would run as a formula. Customer text must never do that.
function safe_(v) {
  return typeof v === 'string' && /^\s*=/.test(v) ? ' ' + v : v;
}
function now_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
}
function newRef_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (let i = 0; i < 4; i++) r += chars[Math.floor(Math.random() * chars.length)];
  return 'ND-' + Utilities.formatDate(new Date(), TZ, 'yyMMdd') + '-' + r;
}
// Compare two secrets without leaking where they differ
function safeEqual_(a, b) {
  const ha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, a, Utilities.Charset.UTF_8);
  const hb = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b, Utilities.Charset.UTF_8);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}
