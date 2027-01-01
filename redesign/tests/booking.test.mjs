// Booking and contact tests. Run with: node redesign/tests/booking.test.mjs
// The D1 stand-in below understands only the statements the worker issues: the two booking statements, and the two
// contact statements that the delegated production Worker (worker/index.js) issues. Any other SQL throws, so a
// changed statement fails here instead of passing silently.
import { webcrypto } from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";
import worker from "../worker/index.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto; // Node 18 fallback; Node 20+ already has it

const ORIGIN = "https://rafaqtech.com";
const DAY = 86_400_000;
const SLOTS = ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];
const INBOX = "rafaqtec@gmail.com";

// These must match the worker's SQL once whitespace is collapsed.
const TAKEN_SQL = "SELECT slot_time FROM bookings WHERE slot_date = ? AND status = 'confirmed'";
const INSERT_SQL =
  "INSERT INTO bookings (name, email, phone, company, service, slot_date, slot_time, notes, ip_hash) " +
  "SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM bookings WHERE ip_hash = ? " +
  "AND created_at > datetime('now', '-1 day')) < 3";
// The contact statements are the production Worker's, copied the same way (whitespace collapsed).
const CONTACT_COUNT_SQL =
  "SELECT COUNT(*) AS count FROM contact_messages WHERE ip_hash = ? AND created_at > datetime('now', '-1 day')";
const CONTACT_INSERT_SQL =
  "INSERT INTO contact_messages (name, email, services, message, ip_hash) VALUES (?, ?, ?, ?, ?) RETURNING id";

// Same text format SQLite's datetime() produces, so string comparison in the fake works like SQLite.
const sqlTime = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

function fakeD1() {
  const db = {
    rows: [],
    contacts: [],
    nextId: 1,
    failWrites: false,
    prepare(sql) {
      const text = sql.replace(/\s+/g, " ").trim();
      return {
        bind: (...args) => ({
          all: async () => query(db, text, args),
          run: async () => query(db, text, args),
          // Like D1: the first row, or null. Production uses this for the contact count and the contact insert.
          first: async () => query(db, text, args).results[0] ?? null,
        }),
      };
    },
  };
  return db;
}

function query(db, sql, args) {
  if (sql === TAKEN_SQL) {
    const [date] = args;
    const results = db.rows
      .filter((r) => r.slot_date === date && r.status === "confirmed")
      .map((r) => ({ slot_time: r.slot_time }));
    return { success: true, results, meta: { changes: 0 } };
  }
  if (sql === INSERT_SQL) {
    if (db.failWrites) throw new Error("D1_ERROR: simulated outage");
    const [name, email, phone, company, service, slot_date, slot_time, notes, ip_hash, countedHash] = args;
    // SQLite evaluates the WHERE (the daily limit) before it writes, so a refused insert never reaches the unique index.
    const cutoff = sqlTime(Date.now() - DAY);
    const recent = db.rows.filter((r) => r.ip_hash === countedHash && r.created_at > cutoff).length;
    if (recent >= 3) return { success: true, results: [], meta: { changes: 0 } };
    const clash = db.rows.some((r) => r.status === "confirmed" && r.slot_date === slot_date && r.slot_time === slot_time);
    if (clash) throw new Error("D1_ERROR: UNIQUE constraint failed: index 'idx_bookings_slot' (SQLITE_CONSTRAINT)");
    const id = db.nextId++;
    db.rows.push({
      id, name, email, phone, company, service, slot_date, slot_time, notes, ip_hash,
      status: "confirmed", created_at: sqlTime(Date.now()),
    });
    return { success: true, results: [], meta: { changes: 1, last_row_id: id } };
  }
  if (sql === CONTACT_COUNT_SQL) {
    const [ipHash] = args;
    const cutoff = sqlTime(Date.now() - DAY);
    const count = db.contacts.filter((c) => c.ip_hash === ipHash && c.created_at > cutoff).length;
    return { success: true, results: [{ count }], meta: { changes: 0 } };
  }
  if (sql === CONTACT_INSERT_SQL) {
    const [name, email, services, message, ip_hash] = args;
    const id = db.contacts.length + 1;
    db.contacts.push({ id, name, email, services, message, ip_hash, forwarded: 0, created_at: sqlTime(Date.now()) });
    return { success: true, results: [{ id }], meta: { changes: 1, last_row_id: id } };
  }
  throw new Error(`fake D1 does not understand: ${sql}`);
}

const fakeAssets = () => ({
  fetched: [],
  async fetch(req) {
    this.fetched.push(new URL(req.url).pathname);
    return new Response("static page", { status: 200 });
  },
});

// RESEND_API_KEY is deliberately absent from the default env.
const newEnv = () => ({ DB: fakeD1(), ASSETS: fakeAssets(), TURNSTILE_SECRET_KEY: "test-secret" });
const makeCtx = () => {
  const pending = [];
  return { pending, waitUntil: (p) => pending.push(p) };
};

let ipCounter = 0;
const freshIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;

async function call(env, path, init = {}, ctx = makeCtx()) {
  const res = await worker.fetch(new Request(`https://rafaqtech.com${path}`, init), env, ctx);
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {}
  return { res, status: res.status, body, text, ctx };
}

// origin: null means "send no Origin header at all".
async function post(env, payload, { ip = freshIp(), origin = ORIGIN, raw, ctx } = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (origin !== null) headers.Origin = origin;
  return call(env, "/api/bookings", { method: "POST", headers, body: raw ?? JSON.stringify(payload) }, ctx);
}

// Dates come from the real clock, so the suite keeps working on any day it runs.
const today = (() => {
  const n = new Date();
  return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
})();
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
// Open days are Saturday to Thursday (getUTCDay() 6, 0, 1, 2, 3, 4). Friday (5) is the closed day.
const weekdayOf = (ms) => new Date(ms).getUTCDay();
const isOpenDay = (ms) => weekdayOf(ms) !== 5;
const firstDate = (pred) => {
  for (let i = 1; ; i++) if (pred(today + i * DAY)) return ymd(today + i * DAY);
};
const OPEN_DAY = firstDate(isOpenDay);
const FRIDAY = firstDate((ms) => weekdayOf(ms) === 5);
const SATURDAY = firstDate((ms) => weekdayOf(ms) === 6);
const THURSDAY = firstDate((ms) => weekdayOf(ms) === 4);
const BEYOND = ymd(today + 31 * DAY);
const DAY30 = today + 30 * DAY;

const form = (over = {}) => ({
  name: "Ahmad Ali",
  email: "ahmad@example.com",
  country: "962",
  phone: "79 123 4567",
  company: "Acme",
  service: "web",
  date: OPEN_DAY,
  time: "10:00",
  notes: "We need a booking site.",
  website: "",
  turnstileToken: "valid-token",
  ...over,
});

let passed = 0;
let failed = 0;
function expect(name, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  -> ${detail}` : ""}`);
}
async function group(name, fn) {
  try {
    await fn();
  } catch (err) {
    expect(`${name}: no exception`, false, err.message);
  }
}

// Silence the worker's error logs so the PASS/FAIL output stays readable. Warnings are kept so a test can check them.
const realConsoleError = console.error;
const realConsoleWarn = console.warn;
const warnings = [];
console.error = () => {};
console.warn = (...args) => warnings.push(args.join(" "));

// Outbound calls are stubbed so the suite never touches the network.
const realFetch = globalThis.fetch;
const outbound = [];
// Cloudflare Turnstile is stubbed too: a token passes only when it is exactly valid-token and the secret is test-secret.
const turnstileCalls = [];
let turnstileDown = false;
let networkDown = false;
globalThis.fetch = async (url, init) => {
  if (String(url) === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
    if (turnstileDown) throw new Error("turnstile down");
    const sent = new URLSearchParams(init.body);
    turnstileCalls.push({ secret: sent.get("secret"), response: sent.get("response"), remoteip: sent.get("remoteip") });
    const ok = sent.get("secret") === "test-secret" && sent.get("response") === "valid-token";
    return new Response(JSON.stringify({ success: ok }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (String(url) !== "https://api.resend.com/emails") throw new Error(`unexpected outbound call to ${url}`);
  if (networkDown) throw new Error("network down");
  outbound.push({ auth: init.headers.Authorization, body: JSON.parse(init.body) });
  return new Response('{"id":"stub"}', { status: 200 });
};

try {
  await group("turnstile: a person must pass the check before anything is stored", async () => {
    const env = newEnv();
    const before = turnstileCalls.length;
    let r = await post(env, form({ turnstileToken: undefined, time: "10:00" }));
    expect("no token is refused with 403 captcha", r.status === 403 && r.body?.error === "captcha", r.status + " " + r.text);
    r = await post(env, form({ turnstileToken: "forged", time: "11:00" }));
    expect("a token Cloudflare rejects is refused with 403 captcha", r.status === 403 && r.body?.error === "captcha", r.status + " " + r.text);
    expect("refused checks store nothing", env.DB.rows.length === 0, String(env.DB.rows.length));
    expect("a missing token is refused without calling Cloudflare, and the forged one is sent with the secret and the visitor IP", turnstileCalls.length === before + 1 && turnstileCalls[before].secret === "test-secret" && turnstileCalls[before].response === "forged" && !!turnstileCalls[before].remoteip, JSON.stringify(turnstileCalls.slice(before)));
    r = await post(env, form({ time: "12:00" }), { ip: "203.0.113.9" });
    expect("a valid token is accepted with 201", r.status === 201, r.status + " " + r.text);
    expect("the accepted booking is stored", env.DB.rows.length === 1);

    const noSecret = { DB: fakeD1(), ASSETS: fakeAssets() };
    const beforeNoSecret = turnstileCalls.length;
    r = await post(noSecret, form({ time: "10:00" }));
    expect("without TURNSTILE_SECRET_KEY bookings are refused with 503 unavailable", r.status === 503 && r.body?.error === "unavailable", r.status + " " + r.text);
    expect("without the secret nothing is stored or checked", noSecret.DB.rows.length === 0 && turnstileCalls.length === beforeNoSecret);

    const honey = newEnv();
    const beforeHoney = turnstileCalls.length;
    r = await post(honey, form({ website: "bot", turnstileToken: undefined }));
    expect("the honeypot still answers 201 without a check", r.status === 201 && honey.DB.rows.length === 0 && turnstileCalls.length === beforeHoney);

    const down = newEnv();
    turnstileDown = true;
    r = await post(down, form({ time: "13:00" }));
    turnstileDown = false;
    expect("if Cloudflare cannot be reached nothing is stored", r.status === 500 && down.DB.rows.length === 0, r.status + " " + r.text);
  });

  await group("availability", async () => {
    const env = newEnv();
    let r = await call(env, `/api/availability?date=${OPEN_DAY}`);
    expect("open day returns 200", r.status === 200);
    expect(
      "open day is open with all seven slots in order",
      r.body?.open === true && JSON.stringify(r.body.slots) === JSON.stringify(SLOTS),
      JSON.stringify(r.body),
    );
    expect("open day echoes the date", r.body?.date === OPEN_DAY);
    expect(
      "response carries no personal data (only date, open, slots)",
      JSON.stringify(Object.keys(r.body).sort()) === '["date","open","slots"]',
    );
    expect("availability sends Cache-Control: no-store", r.res.headers.get("Cache-Control") === "no-store");

    r = await call(env, `/api/availability?date=${FRIDAY}`);
    expect("Friday is 200, closed, no slots", r.status === 200 && r.body?.open === false && r.body.slots.length === 0);

    for (const [label, day] of [
      ["Saturday", SATURDAY],
      ["Thursday", THURSDAY],
    ]) {
      r = await call(env, `/api/availability?date=${day}`);
      expect(
        `${label} is open with all seven slots in order`,
        r.status === 200 && r.body?.open === true && JSON.stringify(r.body.slots) === JSON.stringify(SLOTS),
        JSON.stringify(r.body),
      );
    }

    r = await call(env, `/api/availability?date=${BEYOND}`);
    expect("31 days ahead is 200, closed, no slots", r.status === 200 && r.body?.open === false && r.body.slots.length === 0);

    r = await call(env, `/api/availability?date=2020-01-06`);
    expect("a past date is 200, closed", r.status === 200 && r.body?.open === false && r.body.slots.length === 0);

    // Window edges: today is never bookable; exactly 30 days ahead is open only if it is an open day.
    r = await call(env, `/api/availability?date=${ymd(today)}`);
    expect("today is closed (bookings start tomorrow)", r.status === 200 && r.body?.open === false && r.body.slots.length === 0);
    r = await call(env, `/api/availability?date=${ymd(DAY30)}`);
    expect("30 days ahead follows the open-day rule", r.body?.open === isOpenDay(DAY30));

    for (const path of [
      "/api/availability",
      "/api/availability?date=",
      "/api/availability?date=16-12-2026",
      "/api/availability?date=2026-02-30",
      "/api/availability?date=2026-13-01",
    ]) {
      r = await call(env, path);
      expect(
        `invalid date is 400 invalid/date (${path})`,
        r.status === 400 && r.body?.error === "invalid" && r.body?.field === "date",
        JSON.stringify(r.body),
      );
    }

    const booked = await post(env, form({ date: OPEN_DAY, time: "10:00" }));
    r = await call(env, `/api/availability?date=${OPEN_DAY}`);
    expect(
      "a confirmed booking removes its time from availability",
      booked.status === 201 && JSON.stringify(r.body.slots) === JSON.stringify(SLOTS.slice(1)),
      JSON.stringify(r.body),
    );
  });

  await group("booking success", async () => {
    const env = newEnv();
    const ip = freshIp();
    const r = await post(env, form(), { ip });
    expect("valid booking returns 201", r.status === 201, JSON.stringify(r.body));
    expect(
      "valid booking returns {ok, booking:{id,date,time}}",
      r.body?.ok === true && Number.isInteger(r.body.booking?.id) && r.body.booking?.date === OPEN_DAY && r.body.booking?.time === "10:00",
    );
    expect("booking is stored as confirmed", env.DB.rows.length === 1 && env.DB.rows[0].status === "confirmed");
    expect("the phone is stored as country code plus number", env.DB.rows[0].phone === "+962791234567", env.DB.rows[0].phone);
    expect(
      "stored visitor is a 64-char hash, never the raw IP",
      env.DB.rows[0].ip_hash.length === 64 && !env.DB.rows[0].ip_hash.includes(ip),
    );

    const minimal = newEnv();
    const m = await post(minimal, { name: "Sara", email: "sara@example.com", country: "962", phone: "790000000", service: "ai", date: OPEN_DAY, time: "11:00", turnstileToken: "valid-token" });
    expect(
      "company and notes can be omitted and are stored as empty strings",
      m.status === 201 && minimal.DB.rows[0].phone === "+962790000000" && minimal.DB.rows[0].company === "" && minimal.DB.rows[0].notes === "",
      JSON.stringify(minimal.DB.rows[0]),
    );
  });

  await group("taken slot", async () => {
    const env = newEnv();
    await post(env, form());
    const r = await post(env, form({ name: "Sara Noor", email: "sara@example.com" }));
    expect("same date and time again is 409 slot_taken", r.status === 409 && r.body?.error === "slot_taken", JSON.stringify(r.body));
    expect("the refused duplicate stores nothing", env.DB.rows.length === 1);
  });

  await group("validation", async () => {
    const env = newEnv();
    const cases = [
      ["name shorter than 2 characters", { name: "A" }, "name"],
      ["name longer than 60 characters", { name: "A".repeat(61) }, "name"],
      ["name is not a string", { name: 42 }, "name"],
      ["name missing", { name: undefined }, "name"],
      ["email malformed", { email: "ahmad@" }, "email"],
      ["email longer than 120 characters", { email: `${"a".repeat(110)}@example.com` }, "email"],
      ["phone contains letters", { phone: "call me" }, "phone"],
      ["phone longer than 30 characters", { phone: "1".repeat(31) }, "phone"],
      ["phone longer than 30 characters, though its digits are valid", { phone: `79${" ".repeat(30)}123456789` }, "phone"],
      ["phone is only separators", { phone: "() -." }, "phone"],
      ["phone is a plus sign and separators", { phone: "+ -" }, "phone"],
      ["phone is missing", { phone: undefined }, "phone"],
      ["phone is empty", { phone: "" }, "phone"],
      ["phone typed with +, the code belongs in the dropdown", { phone: "+962 79 123 4567" }, "phone"],
      ["phone typed with 00, the code belongs in the dropdown", { phone: "00962791234567" }, "phone"],
      ["phone typed with the dial code and no plus, the code belongs in the dropdown", { phone: "962 79 123 4567" }, "phone"],
      // These pass the length rule once the trunk 0 is dropped, so only the 00 check refuses them.
      ["phone typed with 00 and a local number", { phone: "00791234567" }, "phone"],
      ["phone typed with Arabic-Indic 00", { phone: "٠٠٧٩١٢٣٤٥٦٧" }, "phone"],
      ["phone with 5 digits", { phone: "12345" }, "phone"],
      ["phone with 13 digits", { phone: "1234567890123" }, "phone"],
      ["phone is not a string", { phone: 791234567 }, "phone"],
      ["country is missing", { country: undefined }, "country"],
      ["country is empty", { country: "" }, "country"],
      ["country is not in the dropdown", { country: "999" }, "country"],
      ["country typed with a plus sign", { country: "+962" }, "country"],
      ["country is a number, not a string", { country: 962 }, "country"],
      ["company longer than 80 characters", { company: "C".repeat(81) }, "company"],
      ["notes longer than 600 characters", { notes: "n".repeat(601) }, "notes"],
      ["service not in the list", { service: "seo" }, "service"],
      ["date in the wrong format", { date: "16/12/2026" }, "date"],
      ["date that is not a real day", { date: "2026-02-30" }, "date"],
      ["date on a Friday (closed day)", { date: FRIDAY }, "date"],
      ["date beyond 30 days", { date: BEYOND }, "date"],
      ["date in the past", { date: "2020-01-06" }, "date"],
      ["time outside the slots", { time: "09:00" }, "time"],
      ["time between two slots", { time: "10:30" }, "time"],
    ];
    for (const [label, over, field] of cases) {
      const r = await post(env, form(over));
      expect(
        `400 invalid/${field}: ${label}`,
        r.status === 400 && r.body?.error === "invalid" && r.body?.field === field,
        `${r.status} ${JSON.stringify(r.body)}`,
      );
    }
    expect("rejected bookings store nothing", env.DB.rows.length === 0);

    // When two fields fail, the first one in form order is reported.
    const order = await post(newEnv(), form({ country: "999", phone: "call me" }));
    expect("two bad fields: country is reported before phone", order.body?.field === "country", JSON.stringify(order.body));
    const orderName = await post(newEnv(), form({ name: "A", phone: "call me" }));
    expect("two bad fields: name is reported before phone", orderName.body?.field === "name", JSON.stringify(orderName.body));

    // Boundary values that must still be accepted (each on its own IP and slot).
    const edges = [
      ["name of exactly 2 characters", form({ name: "Al", time: "11:00" })],
      ["name of exactly 60 characters", form({ name: "N".repeat(60), time: "12:00" })],
      ["email of exactly 120 characters", form({ email: `${"a".repeat(108)}@example.com`, time: "13:00" })],
    ];
    for (const [label, payload] of edges) {
      const r = await post(env, payload);
      expect(`accepted boundary: ${label}`, r.status === 201, `${r.status} ${JSON.stringify(r.body)}`);
    }

    const phoneEnv = newEnv();
    const phoneCases = [
      ["trunk 0 and separators are removed", form({ phone: "(079) 123-4567", time: "10:00" }), "+962791234567"],
      ["spaces and dots are allowed", form({ phone: "79.123.4567", time: "11:00" }), "+962791234567"],
      ["6 digits is the shortest number", form({ phone: "123456", time: "12:00" }), "+962123456"],
      ["12 digits is the longest number", form({ country: "44", phone: "123456789012", time: "13:00" }), "+44123456789012"],
      ["a country code other than Jordan", form({ country: "971", phone: "050 123 4567", time: "14:00" }), "+971501234567"],
      ["Arabic-Indic digits are read as digits", form({ phone: "٠٧٩ ١٢٣ ٤٥٦٧", time: "15:00" }), "+962791234567"],
      ["Persian digits are read as digits", form({ phone: "۰۷۹۱۲۳۴۵۶۷", time: "16:00" }), "+962791234567"],
    ];
    for (const [label, payload, stored] of phoneCases) {
      const r = await post(phoneEnv, payload);
      const row = phoneEnv.DB.rows[phoneEnv.DB.rows.length - 1];
      expect(`accepted phone: ${label}`, r.status === 201 && row?.phone === stored, `${r.status} ${row?.phone}`);
    }

    // Separators, invisible marks and other scripts' digits from pasted text, on their own env so the times don't clash.
    const sepEnv = newEnv();
    const sepCases = [
      ["an en dash used as a separator", form({ phone: "079–123–4567", time: "10:00" })],
      ["a left-to-right mark copied from Arabic text", form({ phone: "‎079 123 4567‏", time: "11:00" })],
      ["fullwidth digits", form({ phone: "０７９ １２３ ４５６７", time: "12:00" })],
      ["a control character inside the number", form({ phone: "079\u0007 123 4567", time: "13:00" })],
    ];
    for (const [label, payload] of sepCases) {
      const r = await post(sepEnv, payload);
      const row = sepEnv.DB.rows[sepEnv.DB.rows.length - 1];
      expect(`accepted phone: ${label}`, r.status === 201 && row?.phone === "+962791234567", `${r.status} ${JSON.stringify(r.body)}`);
    }

    // A pasted line break in a single-line field is turned into a space, so it cannot add a line to the notice.
    const lineEnv = newEnv();
    const ln = await post(lineEnv, form({ name: "Ali\nEmail: other@example.com", time: "10:00" }));
    expect(
      "a line break in a single-line field becomes a space",
      ln.status === 201 && lineEnv.DB.rows[0]?.name === "Ali Email: other@example.com",
      JSON.stringify(lineEnv.DB.rows[0]?.name),
    );

    const malformed = [
      ["body is not JSON", { raw: "{not json" }],
      ["body is a JSON array", { raw: "[]" }],
      ["body is an oversized string", { raw: JSON.stringify({ name: "x".repeat(10001) }) }],
    ];
    for (const [label, opts] of malformed) {
      const r = await post(newEnv(), null, opts);
      expect(`400 invalid/body: ${label}`, r.status === 400 && r.body?.error === "invalid" && r.body?.field === "body", `${r.status}`);
    }
  });

  await group("country list matches the form", async () => {
    const workerSrc = fs.readFileSync(new URL("../worker/index.js", import.meta.url), "utf8");
    const page = fs.readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
    const serverList = /const COUNTRY_CODES = \[([^\]]+)\]/.exec(workerSrc)?.[1].match(/"(\d+)"/g).map((c) => c.slice(1, -1));
    const select = /<select id="bk-country"[\s\S]*?<\/select>/.exec(page)?.[0] ?? "";
    const clientSrc = fs.readFileSync(new URL("../site/js/booking.js", import.meta.url), "utf8");
    const i18nSrc = fs.readFileSync(new URL("../site/js/i18n.js", import.meta.url), "utf8");
    const options = [...select.matchAll(/<option value="(\d+)"[^>]*data-i18n="([^"]+)"/g)].map((m) => ({ code: m[1], key: m[2] }));
    const formList = options.map((o) => o.code);
    expect("the server lists the dial codes", Array.isArray(serverList) && serverList.length > 0);
    expect(
      "the dropdown offers exactly the codes the server accepts",
      JSON.stringify([...formList].sort()) === JSON.stringify([...serverList].sort()),
      `form: ${formList.join(",")} server: ${(serverList || []).join(",")}`,
    );
    expect("Jordan (962) is the default choice", formList[0] === "962");
    expect("the phone field is required in the markup", /<input id="bk-phone"[^>]*\srequired[\s>]/.test(page));
    expect("the country field is required in the markup", /<select id="bk-country"[^>]*\srequired[\s>]/.test(page));
    expect(
      "each option's label key is bk.cc.<its own code>, so a swapped code is caught",
      options.length === 24 && options.every((o) => o.key === `bk.cc.${o.code}`),
      options.map((o) => `${o.code}=${o.key}`).join(" "),
    );

    const sandbox = { window: {} };
    vm.runInNewContext(i18nSrc, sandbox);
    const dict = sandbox.window.RAFAQ_I18N || {};
    const used = new Set([
      ...[...page.matchAll(/data-i18n(?:-aria)?="(bk\.[^"]+)"/g)].map((m) => m[1]),
      ...[...clientSrc.matchAll(/"(bk\.[A-Za-z0-9.]+)"/g)].map((m) => m[1]),
    ]);
    const missing = [...used].filter((k) => !(k in (dict.ar || {})) || !(k in (dict.en || {})));
    expect(
      "every booking key used by the page and the form exists in Arabic and English",
      used.size > 0 && missing.length === 0,
      missing.join(", "),
    );

    const rule = (src, re) => re.exec(src)?.[1];
    const noiseRe = /const PHONE_NOISE = (\/.*\/g);/;
    const natRe = /const NATIONAL(?:_RE)? = (\/.*\/);/;
    expect(
      "the phone separator rule is identical on the server and in the form",
      !!rule(workerSrc, noiseRe) && rule(workerSrc, noiseRe) === rule(clientSrc, noiseRe),
    );
    expect(
      "the national-number rule is identical on the server and in the form",
      !!rule(workerSrc, natRe) && rule(workerSrc, natRe) === rule(clientSrc, natRe),
    );
  });

  await group("honeypot", async () => {
    const env = newEnv();
    const r = await post(env, form({ website: "http://spam.example" }));
    expect("filled honeypot gets 201 {ok:true}", r.status === 201 && JSON.stringify(r.body) === '{"ok":true}', JSON.stringify(r.body));
    expect("filled honeypot stores nothing", env.DB.rows.length === 0);

    const alsoInvalid = await post(env, form({ website: "x", name: "A" }));
    expect("honeypot wins even over invalid fields, so bots learn nothing", alsoInvalid.status === 201 && env.DB.rows.length === 0);
  });

  await group("origin", async () => {
    const env = newEnv();
    for (const origin of [
      "https://evil.example",
      "https://rafaqtech.com.evil.example",
      "https://notrafaqtech.com",
      "https://evilworkers.dev",
      "https://attacker.workers.dev",
      "https://other-app.example.workers.dev",
      "null",
    ]) {
      const r = await post(env, form(), { origin });
      expect(`foreign origin "${origin}" is 403 forbidden`, r.status === 403 && r.body?.error === "forbidden", `${r.status}`);
    }
    const none = await post(env, form(), { origin: null });
    expect("missing Origin header is 403 forbidden", none.status === 403 && none.body?.error === "forbidden");
    expect("refused origins store nothing", env.DB.rows.length === 0);

    const allowed = [
      "https://rafaqtech.com",
      "https://www.rafaqtech.com",
      "https://rafaq-next.example.workers.dev",
      "http://localhost:8787",
      "http://127.0.0.1:8787",
    ];
    for (let i = 0; i < allowed.length; i++) {
      const r = await post(env, form({ time: SLOTS[i + 1] }), { origin: allowed[i] });
      expect(`allowed origin ${allowed[i]} is accepted`, r.status === 201, `${r.status} ${JSON.stringify(r.body)}`);
    }
  });

  await group("bookings start tomorrow", async () => {
    const env = newEnv();
    const r = await post(env, form({ date: ymd(today), time: "10:00" }), { origin: "https://rafaqtech.com" });
    expect("a booking for today is 400 invalid/date", r.status === 400 && r.body?.error === "invalid" && r.body?.field === "date", `${r.status} ${JSON.stringify(r.body)}`);
    expect("the refused same-day booking stores nothing", env.DB.rows.length === 0);
  });

  await group("closed Friday and last start time", async () => {
    const env = newEnv();
    const friday = await post(env, form({ date: FRIDAY, time: "10:00" }));
    expect(
      "a booking on a Friday is 400 invalid/date",
      friday.status === 400 && friday.body?.error === "invalid" && friday.body?.field === "date",
      `${friday.status} ${JSON.stringify(friday.body)}`,
    );
    expect("the refused Friday booking stores nothing", env.DB.rows.length === 0);

    const last = await post(env, form({ date: SATURDAY, time: "16:00" }));
    expect("a Saturday booking at 16:00 (last start, ends 17:00) is 201", last.status === 201, `${last.status} ${JSON.stringify(last.body)}`);

    const late = await post(env, form({ date: SATURDAY, time: "17:00" }));
    expect(
      "a Saturday booking at 17:00 (after the last start) is 400 invalid/time",
      late.status === 400 && late.body?.error === "invalid" && late.body?.field === "time",
      `${late.status} ${JSON.stringify(late.body)}`,
    );
    expect("only the 16:00 booking is stored", env.DB.rows.length === 1 && env.DB.rows[0].slot_time === "16:00");
  });

  await group("rate limit", async () => {
    const env = newEnv();
    const ip = freshIp();
    for (const time of ["10:00", "11:00", "12:00"]) {
      const r = await post(env, form({ time }), { ip });
      expect(`booking ${time} from one IP is accepted (1 to 3)`, r.status === 201, `${r.status}`);
    }
    const fourth = await post(env, form({ time: "13:00" }), { ip });
    expect("4th booking from one IP is 429 too_many", fourth.status === 429 && fourth.body?.error === "too_many", `${fourth.status}`);
    expect("the refused 4th booking stores nothing", env.DB.rows.length === 3);

    const other = await post(env, form({ time: "13:00" }), { ip: freshIp() });
    expect("another IP is not limited by the first one", other.status === 201);

    // Age every row to 25 hours, past the rolling window, and the first IP may book again.
    for (const row of env.DB.rows) row.created_at = sqlTime(Date.now() - 25 * 3600e3);
    const again = await post(env, form({ time: "14:00" }), { ip });
    expect("after the 24-hour window passes, the same IP can book again", again.status === 201, `${again.status}`);
  });

  await group("server errors", async () => {
    const env = newEnv();
    env.DB.failWrites = true;
    const r = await post(env, form());
    expect("database write failure is 500 server_error", r.status === 500 && r.body?.error === "server_error", `${r.status}`);

    const broken = { DB: { prepare() { throw new Error("db down"); } }, ASSETS: fakeAssets() };
    const a = await call(broken, `/api/availability?date=${OPEN_DAY}`);
    expect("database read failure is 500 server_error", a.status === 500 && a.body?.error === "server_error", `${a.status}`);
  });

  await group("routing", async () => {
    const env = newEnv();
    const bookingGet = await call(env, "/api/bookings");
    expect("GET /api/bookings is 405", bookingGet.status === 405 && bookingGet.body?.error === "method_not_allowed");
    const availPost = await call(env, `/api/availability?date=${OPEN_DAY}`, { method: "POST", body: "{}" });
    expect("POST /api/availability is 405", availPost.status === 405);
    const unknown = await call(env, "/api/nope");
    expect("unknown /api path is 404", unknown.status === 404);
    const page = await call(env, "/");
    expect("non-API paths go to env.ASSETS", page.text === "static page" && env.ASSETS.fetched.includes("/"));
    // /api/contact is no longer a 404 here; its checks are in "contact delegation" below.
  });

  await group("contact delegation", async () => {
    const env = newEnv();

    // A POST from a foreign site is refused by this preview, before the production handler sees it.
    const attackCtx = makeCtx();
    const attack = await call(
      env,
      "/api/contact",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://attacker.workers.dev" },
        body: JSON.stringify({ name: "Ahmad", email: "ahmad@example.com", message: "Hello there" }),
      },
      attackCtx,
    );
    expect(
      "POST /api/contact from attacker.workers.dev is 403 forbidden",
      attack.status === 403 && attack.body?.error === "forbidden",
      `${attack.status} ${attack.text}`,
    );
    expect("the refused foreign contact stores nothing", env.DB.contacts.length === 0);

    const noOrigin = await call(env, "/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Ahmad", email: "ahmad@example.com", message: "Hello there" }),
    });
    expect("POST /api/contact with no Origin is 403 forbidden", noOrigin.status === 403 && noOrigin.body?.error === "forbidden", `${noOrigin.status}`);

    // A GET is not refused by this preview. It goes to the production handler, which answers 405.
    const get = await call(env, "/api/contact");
    expect(
      "GET /api/contact is 405 method_not_allowed from the production handler (not 404)",
      get.status === 405 && get.body?.error === "method_not_allowed",
      `${get.status} ${get.text}`,
    );
    expect("GET /api/contact is not handed to the static files", !env.ASSETS.fetched.includes("/api/contact"));

    // A POST from one of our own origins is passed to the production handler, which validates and saves it.
    const okCtx = makeCtx();
    const ok = await call(
      env,
      "/api/contact",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN },
        body: JSON.stringify({ name: "Ahmad", email: "ahmad@example.com", message: "Hello there" }),
      },
      okCtx,
    );
    await Promise.all(okCtx.pending);
    expect(
      "POST /api/contact from an allowed origin is not 403 and not 404",
      ok.status !== 403 && ok.status !== 404,
      `${ok.status} ${ok.text}`,
    );
    expect("POST /api/contact from an allowed origin is saved (201 ok with id)", ok.status === 201 && ok.body?.ok === true && Number.isInteger(ok.body?.id), `${ok.status} ${ok.text}`);
    expect(
      "the saved contact message is in contact_messages, not in bookings",
      env.DB.contacts.length === 1 && env.DB.contacts[0].email === "ahmad@example.com" && env.DB.rows.length === 0,
    );
    expect("the allowed contact request is not handed to the static files", !env.ASSETS.fetched.includes("/api/contact"));

    // The production handler still validates the body, so an invalid message is answered by it.
    const bad = await call(env, "/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ name: "A", email: "not-an-email", message: "Hi" }),
    });
    expect("an invalid contact message is 400 invalid from the production handler", bad.status === 400 && bad.body?.error === "invalid", `${bad.status} ${bad.text}`);
    expect("the invalid contact message stores nothing more", env.DB.contacts.length === 1);
  });

  await group("reviews are not served here", async () => {
    const env = newEnv();
    const get = await call(env, "/api/reviews");
    expect("GET /api/reviews is 404 not_found", get.status === 404 && get.body?.error === "not_found", `${get.status} ${get.text}`);
    const write = await call(env, "/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: "{}",
    });
    expect("POST /api/reviews is 404 not_found", write.status === 404 && write.body?.error === "not_found", `${write.status} ${write.text}`);
    expect("/api/reviews is not handed to the static files", env.ASSETS.fetched.length === 0, JSON.stringify(env.ASSETS.fetched));
  });

  await group("emails", async () => {
    // Without a key: nothing is sent, and the booking is still saved.
    const quiet = newEnv();
    const ctxQuiet = makeCtx();
    outbound.length = 0;
    warnings.length = 0;
    const q = await post(quiet, form(), { ctx: ctxQuiet });
    await Promise.all(ctxQuiet.pending);
    expect("no RESEND_API_KEY: booking saved and nothing sent", q.status === 201 && quiet.DB.rows.length === 1 && outbound.length === 0);
    expect(
      "no RESEND_API_KEY: the worker logs that no emails were sent",
      warnings.some((w) => w.includes("RESEND_API_KEY is not set") && w.includes("no emails were sent")),
      JSON.stringify(warnings),
    );

    // With a key: the visitor gets a confirmation, and the inbox gets a notice with reply-to set to the visitor.
    const keyed = { ...newEnv(), RESEND_API_KEY: "re_test_key" };
    const ctxKeyed = makeCtx();
    outbound.length = 0;
    warnings.length = 0;
    const k = await post(keyed, form({ email: "visitor@example.com", time: "11:00" }), { ctx: ctxKeyed });
    await Promise.all(ctxKeyed.pending);
    expect("with key: no missing-key warning", !warnings.some((w) => w.includes("RESEND_API_KEY is not set")), JSON.stringify(warnings));
    const notice = outbound.find((m) => m.body.to?.[0] === INBOX);
    const confirm = outbound.find((m) => m.body.to?.[0] === "visitor@example.com");
    expect("with key: booking still returns 201", k.status === 201);
    expect("with key: two emails are sent", outbound.length === 2 && notice && confirm, `sent ${outbound.length}`);
    expect("with key: inbox notice has reply_to set to the visitor", notice?.body.reply_to === "visitor@example.com");
    expect("with key: inbox notice shows the international phone number", notice?.body.text.includes("Phone: +962791234567"));
    expect("with key: requests use the bearer key", outbound.every((m) => m.auth === "Bearer re_test_key"));
    expect(
      "with key: sender is RafaqTech and the address is still noreply@rafaqtech.com",
      outbound.every((m) => m.body.from === "RafaqTech <noreply@rafaqtech.com>"),
      JSON.stringify(outbound.map((m) => m.body.from)),
    );
    expect("with key: no email text uses the old spaced brand name", !JSON.stringify(outbound).includes("Rafaq Technology"));

    // A failing email service must never change the visitor's answer.
    const down = { ...newEnv(), RESEND_API_KEY: "re_test_key" };
    const ctxDown = makeCtx();
    networkDown = true;
    const d = await post(down, form({ time: "12:00" }), { ctx: ctxDown });
    await Promise.all(ctxDown.pending);
    networkDown = false;
    expect("email network failure: still 201, booking kept", d.status === 201 && down.DB.rows.length === 1, `${d.status}`);
  });
} finally {
  globalThis.fetch = realFetch;
  console.error = realConsoleError;
  console.warn = realConsoleWarn;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
