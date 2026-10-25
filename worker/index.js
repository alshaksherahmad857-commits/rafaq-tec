/* ==========================================================
   Rafaq Tec — Worker
   Serves the static site and small APIs backed by D1.
   GET  /api/reviews  → latest published reviews
   POST /api/reviews  → add a review (shown on the site right away)
   POST /api/contact  → save a contact message, then email it to the inbox
                        (Resend when RESEND_API_KEY is set, FormSubmit until then)
   ========================================================== */

const LIMITS = { name: 60, company: 80, text: 600, minText: 10, perDay: 3, list: 60 };
const CONTACT = {
  inbox: "rafaqtec@gmail.com",
  site: "https://rafaqtech.com",
  fromAddress: "noreply@rafaqtech.com",
  perDay: 10,
  minMessage: 2,
  maxMessage: 3000,
};
// Requests from other sites are refused, so the forms can't be abused from elsewhere.
const ALLOWED_HOSTS = /^(www\.)?rafaqtech\.com$|\.workers\.dev$|^localhost$|^127\.0\.0\.1$/;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // One address for the site: www goes to the main domain, so search engines index a single version.
    if (url.hostname === "www.rafaqtech.com") {
      return Response.redirect(`https://rafaqtech.com${url.pathname}${url.search}`, 301);
    }
    if (url.pathname === "/api/contact") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
      try {
        return await sendContact(request, env, ctx);
      } catch (err) {
        console.error(err);
        return json({ error: "server_error" }, 500);
      }
    }
    if (url.pathname === "/api/reviews") {
      try {
        if (request.method === "GET") return await listReviews(env);
        if (request.method === "POST") return await addReview(request, env);
        return json({ error: "method_not_allowed" }, 405);
      } catch (err) {
        console.error(err);
        return json({ error: "server_error" }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

async function listReviews(env) {
  const { results } = await env.DB.prepare(
    "SELECT id, name, company, rating, text, created_at FROM reviews WHERE hidden = 0 ORDER BY created_at DESC LIMIT ?"
  ).bind(LIMITS.list).all();
  return json({ reviews: results }, 200, { "Cache-Control": "no-store" });
}

async function addReview(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !ALLOWED_HOSTS.test(new URL(origin).hostname)) return json({ error: "forbidden" }, 403);

  let data;
  try { data = await request.json(); } catch { return json({ error: "invalid" }, 400); }

  // Bots fill the hidden "website" field; answer as if it worked and store nothing.
  if (data.website) return json({ ok: true, review: null }, 201);

  const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  const name = clean(data.name, LIMITS.name);
  const company = clean(data.company, LIMITS.company);
  const text = String(data.text ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, LIMITS.text);
  const rating = Number(data.rating);

  if (name.length < 2 || text.length < LIMITS.minText || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return json({ error: "invalid" }, 400);
  }

  // A few reviews per visitor per day at most. Only a salted hash of the IP is kept.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256(`rafaqtec-reviews:${ip}`);
  const { count } = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM reviews WHERE ip_hash = ? AND created_at > datetime('now', '-1 day')"
  ).bind(ipHash).first();
  if (count >= LIMITS.perDay) return json({ error: "too_many" }, 429);

  const review = await env.DB.prepare(
    "INSERT INTO reviews (name, company, rating, text, ip_hash) VALUES (?, ?, ?, ?, ?) RETURNING id, name, company, rating, text, created_at"
  ).bind(name, company, rating, text, ipHash).first();

  return json({ ok: true, review }, 201);
}

async function sendContact(request, env, ctx) {
  const origin = request.headers.get("Origin");
  if (!origin || !ALLOWED_HOSTS.test(new URL(origin).hostname)) return json({ error: "forbidden" }, 403);

  let data;
  try { data = await request.json(); } catch { return json({ error: "invalid" }, 400); }

  // Bots fill the hidden "website" field; answer as if it worked and store nothing.
  if (data.website) return json({ ok: true }, 201);

  const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  const name = clean(data.name, 80);
  const email = clean(data.email, 254);
  const services = clean(data.services, 200);
  const subject = clean(data.subject, 120) || "Project enquiry";
  const message = String(data.message ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, CONTACT.maxMessage);

  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < CONTACT.minMessage) {
    return json({ error: "invalid" }, 400);
  }

  // A few messages per visitor per day at most. Only a salted hash of the IP is kept.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256(`rafaqtec-contact:${ip}`);
  const { count } = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM contact_messages WHERE ip_hash = ? AND created_at > datetime('now', '-1 day')"
  ).bind(ipHash).first();
  if (count >= CONTACT.perDay) return json({ error: "too_many" }, 429);

  // Save first, so the message is kept even if the email service is slow or down.
  const saved = await env.DB.prepare(
    "INSERT INTO contact_messages (name, email, services, message, ip_hash) VALUES (?, ?, ?, ?, ?) RETURNING id"
  ).bind(name, email, services, message, ipHash).first();

  // The visitor gets the answer now; the email goes out in the background.
  ctx.waitUntil(forwardContact(env, saved.id, { name, email, services, message, subject }));
  return json({ ok: true, id: saved.id }, 201);
}

async function forwardContact(env, id, fields) {
  try {
    const accepted = env.RESEND_API_KEY ? await sendWithResend(env, fields) : await sendWithFormSubmit(fields);
    if (accepted) {
      await env.DB.prepare("UPDATE contact_messages SET forwarded = 1 WHERE id = ?").bind(id).run();
    } else {
      console.error("Message", id, "was not accepted by the email service; it stays saved in contact_messages");
    }
  } catch (err) {
    console.error("Sending message", id, "failed", err);
  }
}

async function sendWithResend(env, { name, email, services, message, subject }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": "rafaqtech-contact/1.0",
    },
    body: JSON.stringify({
      from: senderLabel(name),
      to: [CONTACT.inbox],
      reply_to: email,
      subject,
      text: `Name: ${name}\nEmail: ${email}\nServices: ${services || "-"}\n\n${message}`,
    }),
  });
  if (!res.ok) console.error("Resend refused the message", res.status, (await res.text()).slice(0, 300));
  return res.ok;
}

async function sendWithFormSubmit({ name, email, services, message, subject }) {
  // FormSubmit ties each activation to the site it came from, so the request carries the site's address.
  const res = await fetch(`https://formsubmit.co/ajax/${CONTACT.inbox}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Origin: CONTACT.site,
      Referer: `${CONTACT.site}/`,
    },
    body: JSON.stringify({
      name, email, services: services || "-", message,
      _subject: subject, _template: "table", _captcha: "false",
    }),
  });
  const text = await res.text();
  let result = {};
  try { result = JSON.parse(text); } catch {}
  const accepted = res.ok && String(result.success) === "true";
  if (!accepted) console.error("FormSubmit refused the message", res.status, text.slice(0, 300));
  return accepted;
}

// The email shows the visitor's name as the sender, so the inbox reads "Ahmad <noreply@...>".
function senderLabel(name) {
  return `"${name.replace(/"/g, "")}" <${CONTACT.fromAddress}>`;
}

async function sha256(input) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}
