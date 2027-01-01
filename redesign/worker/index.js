import production from "../../worker/index.js";

/* ==========================================================
   RafaqTech — booking API (redesigned site)
   GET  /api/availability?date=YYYY-MM-DD → open consultation times for one day
   POST /api/bookings                      → book one time, then send the emails
   POST /api/contact                       → the production contact handler (worker/index.js), after the origin check here
   Any other path goes to the static files (env.ASSETS).
   ========================================================== */

// Times are plain strings in company local time. Nothing here converts timezones.
// Each consultation lasts one hour, so the last start time (16:00) ends at 17:00.
const SLOTS = ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];
const SERVICES = ["web", "mobile", "ai", "uiux", "other"];
const WINDOW_DAYS = 30; // bookable from tomorrow up to 30 days ahead, inclusive. Today is never bookable.
const MAX_PER_DAY = 3; // bookings per visitor in any rolling 24 hours
const MAX_BODY = 10000; // characters. A legal booking is far smaller, so bigger bodies are refused before parsing
const INBOX = "rafaqtec@gmail.com";
const FROM = "RafaqTech <noreply@rafaqtech.com>";
const DAY_MS = 86_400_000;
// Only our own pages may book. Browsers on other sites are refused. This is not access control: a script can
// send any Origin header, so the per-visitor daily limit is what limits it.
// The workers.dev entry is this preview's own address only. Any other workers.dev site is refused.
const ALLOWED_HOST = /^(www\.)?rafaqtech\.com$|^rafaq-next\.[a-z0-9-]+\.workers\.dev$|^localhost$|^127\.0\.0\.1$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // same shape check as the contact endpoint
// Dial codes the booking form offers, digits only. Keep them in step with the options in site/index.html:
// tests/booking.test.mjs compares the two lists.
const COUNTRY_CODES = ["962", "970", "966", "971", "965", "974", "973", "968", "967", "964", "963", "961", "20", "218", "216", "213", "212", "249", "90", "1", "44", "49", "33", "91"];
// The phone number is required: 6 to 12 digits once spaces, dashes, dots and brackets are removed.
const NATIONAL = /^\d{6,12}$/;

const TAKEN_SLOTS = "SELECT slot_time FROM bookings WHERE slot_date = ? AND status = 'confirmed'";

// The daily limit and the insert run as one statement. A separate count query first would let two
// simultaneous requests from one IP both see 2 bookings and both get through. When the limit is already
// reached, SQLite inserts nothing (changes = 0). A taken slot makes the insert fail on the unique index.
// ip_hash is bound twice: once for the stored column, once for the count.
const INSERT_BOOKING = `
  INSERT INTO bookings (name, email, phone, company, service, slot_date, slot_time, notes, ip_hash)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE (SELECT COUNT(*) FROM bookings WHERE ip_hash = ? AND created_at > datetime('now', '-1 day')) < ${MAX_PER_DAY}`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/availability") return await availability(request, env, url);
      if (url.pathname === "/api/bookings") return await createBooking(request, env, ctx);
      if (url.pathname === "/api/contact") return await contact(request, env, ctx);
      if (url.pathname.startsWith("/api/")) return json({ error: "not_found" }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: "server_error" }, 500);
    }
    // Everything that is not the API is the static site.
    return env.ASSETS.fetch(request);
  },
};

// Cloudflare Turnstile: a check that a person filled in the form, not a script. The widget on the page gives the
// token. Cloudflare checks it before anything is stored, and each token works only once.
const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

async function turnstilePasses(request, env, token) {
  if (typeof token !== "string" || token === "" || token.length > 2048) return false;
  const payload = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) payload.set("remoteip", ip);
  const res = await fetch(TURNSTILE_VERIFY, { method: "POST", body: payload });
  if (!res.ok) return false;
  const result = await res.json().catch(() => null);
  return result !== null && result.success === true;
}

// Availability is public, so it returns dates and times only, never names or contact details.
async function availability(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const date = url.searchParams.get("date") ?? "";
  const state = dayState(date);
  if (state === "invalid") return json({ error: "invalid", field: "date" }, 400);
  if (state === "closed") return json({ date, open: false, slots: [] });

  const { results } = await env.DB.prepare(TAKEN_SLOTS).bind(date).all();
  const taken = new Set(results.map((r) => r.slot_time));
  return json({ date, open: true, slots: SLOTS.filter((t) => !taken.has(t)) });
}

async function createBooking(request, env, ctx) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!allowedOrigin(request.headers.get("Origin"))) return json({ error: "forbidden" }, 403);

  // Read as text first, so an oversized body is refused before anything is parsed.
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: "invalid", field: "body" }, 400);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid", field: "body" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid", field: "body" }, 400);

  // Honeypot: people never see the "website" field, so a filled one means a bot. The bot gets the same
  // reply as a real booking, nothing is stored, and this runs before validation so the bot learns no rules.
  if (String(body.website ?? "").trim() !== "") return json({ ok: true }, 201);

  // The check comes after the honeypot (a filled honeypot gets no check) and before validation and storage.
  if (!env.TURNSTILE_SECRET_KEY) return json({ error: "unavailable" }, 503);
  if (!(await turnstilePasses(request, env, body.turnstileToken))) return json({ error: "captcha" }, 403);


  const check = validate(body);
  if (check.field) return json({ error: "invalid", field: check.field }, 400);
  const v = check.values;

  const ipHash = await visitorHash(request);
  let result;
  try {
    result = await env.DB.prepare(INSERT_BOOKING)
      .bind(v.name, v.email, v.phone, v.company, v.service, v.date, v.time, v.notes, ipHash, ipHash)
      .run();
  } catch (err) {
    // The partial unique index fired, so someone else confirmed this slot first.
    if (/UNIQUE constraint failed/.test(err?.message ?? "")) return json({ error: "slot_taken" }, 409);
    throw err;
  }
  // No row was written, so the visitor is already at the daily limit.
  if (result.meta.changes === 0) return json({ error: "too_many" }, 429);

  const booking = { id: result.meta.last_row_id, date: v.date, time: v.time };
  // The emails go out after the reply. Without a key the booking is still saved and nothing is sent.
  if (env.RESEND_API_KEY) ctx.waitUntil(sendEmails(env.RESEND_API_KEY, v, booking));
  else console.warn("RESEND_API_KEY is not set: booking", booking.id, "is saved, but no emails were sent.");
  return json({ ok: true, booking }, 201);
}

// The contact form is answered by the production Worker (worker/index.js), which is not changed here. The only check
// added in this preview is the origin check below, so a POST from a foreign site is refused before production sees it.
// A GET is passed straight through, so the production 405 still applies.
async function contact(request, env, ctx) {
  if (request.method === "POST" && !allowedOrigin(request.headers.get("Origin"))) return json({ error: "forbidden" }, 403);
  return production.fetch(request, env, ctx);
}

// Browsers send Origin on POSTs from our own pages, so a missing or foreign Origin is refused.
function allowedOrigin(origin) {
  if (!origin) return false;
  try {
    return ALLOWED_HOST.test(new URL(origin).hostname);
  } catch {
    return false;
  }
}

// Phone separators and invisible characters. Spaces, dashes, dots and brackets are separators; control
// characters and invisible direction marks (copied from Arabic text) are dropped. booking.js has the same list.
const PHONE_NOISE = /[\s\-().\u0000-\u001f\u007f\u2010-\u2015\u2212\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

// Arabic-Indic, Persian and fullwidth digits become ASCII, so a number typed on another keyboard is accepted.
function asciiDigits(s) {
  return s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\uff10-\uff19]/g, (d) => String(d.charCodeAt(0) - 0xff10));
}

// The national part of a phone number: digits only, without the country code and without the trunk 0
// (the 0 that people write before a local number). Returns null when the number is not usable.
// A number typed with + or 00 is refused, because the country code belongs in the dropdown.
function nationalNumber(raw, country) {
  const digits = asciiDigits(raw).replace(PHONE_NOISE, "");
  if (digits.startsWith("+") || digits.startsWith("00")) return null;
  const national = digits.startsWith("0") ? digits.slice(1) : digits;
  // A dial code typed in front of the number belongs in the dropdown, so it is refused.
  if (typeof country === "string" && country !== "" && national.startsWith(country)) return null;
  return NATIONAL.test(national) ? national : null;
}

// Returns the first field that fails, in form order, or the cleaned values.
// The phone is stored in international form, for example +962796217414.
function validate(b) {
  const v = {
    name: oneLine(b.name),
    email: oneLine(b.email),
    country: oneLine(b.country),
    phone: oneLine(b.phone),
    company: oneLine(b.company),
    service: oneLine(b.service),
    date: oneLine(b.date),
    time: oneLine(b.time),
    notes: text(b.notes),
  };
  // A phone that is not a string, or is too long, has no national number.
  const national = v.phone === null || v.phone.length > 30 ? null : nationalNumber(v.phone, v.country);
  // null means the value was not a string at all, which also counts as a failure.
  const fails = {
    name: v.name === null || chars(v.name) < 2 || chars(v.name) > 60,
    email: v.email === null || v.email.length > 120 || !EMAIL.test(v.email),
    country: v.country === null || !COUNTRY_CODES.includes(v.country),
    phone: national === null,
    company: v.company === null || chars(v.company) > 80,
    service: !SERVICES.includes(v.service),
    date: v.date === null || dayState(v.date) !== "open",
    time: !SLOTS.includes(v.time),
    notes: v.notes === null || chars(v.notes) > 600,
  };
  const first = Object.keys(fails).find((k) => fails[k]);
  return first ? { field: first } : { values: { ...v, phone: "+" + v.country + national } };
}

// Trims a form value. Missing counts as "". Non-strings become null so validation rejects them.
// Control characters go, so pasted junk can't break the email layout.
function text(value) {
  if (value == null) return "";
  if (typeof value !== "string") return null;
  return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
}

// For single-line fields. Tabs and line breaks become spaces, so a typed or pasted line break cannot add
// a line to the notice that goes to the inbox.
function oneLine(value) {
  const s = text(value);
  return s === null ? null : s.replace(/[\t\n]+/g, " ").trim();
}

// Counts characters rather than UTF-16 units, so Arabic and emoji names are measured correctly.
const chars = (s) => [...s].length;

// Turns "YYYY-MM-DD" into UTC midnight. Returns null for anything that is not a real calendar date.
// The round trip through Date catches impossible dates such as 2026-02-30, which Date would roll over.
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null;
}

// "invalid" = not a real date. "closed" = Friday, today or earlier, or beyond the window. "open" = bookable.
// Open days are Saturday to Thursday. Friday is always closed, so the company is open Saturday to Thursday.
// Days are counted in UTC, because Workers run in UTC. Today is closed, so every booking is at least a
// day ahead. That keeps the rule correct without knowing the company's timezone or the time of day.
function dayState(s) {
  const t = parseDate(s);
  if (t === null) return "invalid";
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysAhead = Math.round((t - today) / DAY_MS);
  const friday = new Date(t).getUTCDay() === 5; // 0 = Sunday, 5 = Friday, 6 = Saturday
  return friday || daysAhead < 1 || daysAhead > WINDOW_DAYS ? "closed" : "open";
}

// The visitor is the IP, hashed with a fixed namespace prefix (not a secret salt), so the table never holds a raw address.
// A determined party could still test likely addresses against the hash, so this is pseudonymous, not anonymous.
// The namespace prefix follows the contact endpoint's approach and keeps the hashes unlinkable across tables.
async function visitorHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`rafaqtec-bookings:${ip}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The confirmation goes to the visitor and the notice goes to the inbox. Neither throws, so a failed
// email is logged and the saved booking stays confirmed.
async function sendEmails(key, v, booking) {
  const when = `${booking.date} ${booking.time}`;
  const confirmation = {
    to: [v.email],
    reply_to: INBOX, // the body says "reply to this email", so replies must reach the inbox
    subject: "Your consultation is booked - RafaqTech",
    text: [
      `Hello ${v.name},`,
      "",
      `Your consultation with RafaqTech is booked for ${when} (company local time).`,
      `Booking reference: #${booking.id}`,
      "",
      `مرحباً ${v.name}،`,
      `تم تأكيد حجز استشارتك مع RafaqTech بتاريخ ${when} (بتوقيت الشركة).`,
      `رقم الحجز: #${booking.id}`,
      "",
      `To change it, reply to this email or write to ${INBOX}.`,
    ].join("\n"),
  };
  const notice = {
    to: [INBOX],
    reply_to: v.email, // replying in the inbox goes straight to the visitor
    subject: `New consultation booking: ${v.service} ${when}`,
    text: [
      `Reference: #${booking.id}`,
      `When: ${when}`,
      `Service: ${v.service}`,
      `Name: ${v.name}`,
      `Email: ${v.email}`,
      `Phone: ${v.phone || "-"}`,
      `Company: ${v.company || "-"}`,
      "",
      v.notes || "(no notes)",
    ].join("\n"),
  };
  await Promise.all([sendEmail(key, confirmation), sendEmail(key, notice)]);
}

async function sendEmail(key, mail) {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, ...mail }),
    });
    if (!res.ok) console.error("Resend refused a booking email", res.status);
  } catch (err) {
    console.error("Booking email failed", err);
  }
}

// Every API answer is no-store. Availability changes with each booking, so no cache may keep an old answer.
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
