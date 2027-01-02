// Builds the Arabic pages under public/ar/ as real HTML that a search engine reads without running
// JavaScript. Source: each English page in public/ and the Arabic strings in public/js/i18n.js.
// Run from the repo root after changing a page or the strings:
//   node tools/build-ar.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
// English page -> its URL path. The Arabic copy goes to ar/<same path>.
const PAGES = { "index.html": "/", "services.html": "/services", "about.html": "/about", "work/elderlymed.html": "/work/elderlymed", "work/jude.html": "/work/jude", "work/oil-discovery.html": "/work/oil-discovery",
  ...Object.fromEntries(["web", "mobile", "ecommerce", "uiux", "ai", "cloud", "seo", "support"].map((s) => [`services/${s}.html`, `/services/${s}`])) };
const ORIGIN = "https://rafaqtech.com";
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

// Arabic names for the service offers, keyed by the English name in index.html's JSON-LD.
// The generator stops with an error when an English offer has no entry here.
const SERVICES_AR = {
  "Website design and development": "تصميم المواقع الإلكترونية وتطويرها",
  "Full stack web development": "تطوير الويب المتكامل",
  "Mobile app development": "تطوير تطبيقات الجوال",
  "AI engineering and machine learning": "الذكاء الاصطناعي وتعلم الآلة",
  "Data science": "علم البيانات",
  "UI/UX design and consultation": "تصميم واجهات المستخدم وتجربة المستخدم",
};
const AR_NAME = "شركة رفق التقنية لتصميم المواقع الالكترونية";
const AR_ALTERNATE_NAMES = ["RafaqTech", "رفق تك", AR_NAME];
// The visible tagline on the Arabic page; the JSON-LD slogan must match it
const TAGLINE_AR = "أقوى معاً";

const i18n = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(SITE, "js", "i18n.js"), "utf8"), i18n);
const AR = i18n.window.RAFAQ_I18N.ar;

// ---------- tokenizer: tags, text and comments; script and style bodies are raw text ----------
function tokenize(s) {
  const toks = [];
  let i = 0;
  const n = s.length;
  while (i < n) {
    if (s.startsWith("<!--", i)) {
      const e = s.indexOf("-->", i + 4);
      const end = e < 0 ? n : e + 3;
      toks.push({ t: "raw", s: i, e: end });
      i = end;
    } else if (s[i] === "<" && (s[i + 1] === "!" || s[i + 1] === "?")) {
      const e = s.indexOf(">", i);
      toks.push({ t: "raw", s: i, e: e + 1 });
      i = e + 1;
    } else if (s[i] === "<" && /[a-zA-Z\/]/.test(s[i + 1] || "")) {
      let j = i + 1;
      let q = null;
      for (; j < n; j++) {
        const c = s[j];
        if (q) { if (c === q) q = null; }
        else if (c === '"' || c === "'") q = c;
        else if (c === ">") break;
      }
      const text = s.slice(i, j + 1);
      const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/.exec(text);
      const closing = m[1] === "/";
      const name = m[2].toLowerCase();
      toks.push({ t: closing ? "close" : "open", name, s: i, e: j + 1, text });
      i = j + 1;
      if (!closing && (name === "script" || name === "style")) {
        const re = new RegExp("</" + name + "\\s*>", "ig");
        re.lastIndex = i;
        const found = re.exec(s);
        const ce = found ? found.index : n;
        if (ce > i) toks.push({ t: "raw", s: i, e: ce });
        if (found) {
          toks.push({ t: "close", name, s: found.index, e: found.index + found[0].length, text: found[0] });
          i = found.index + found[0].length;
        } else i = n;
      }
    } else {
      let j = s.indexOf("<", i + 1);
      if (j < 0) j = n;
      toks.push({ t: "text", s: i, e: j });
      i = j;
    }
  }
  return toks;
}

function attrsOf(text) {
  const body = text.replace(/^<\/?[a-zA-Z][a-zA-Z0-9-]*/, "").replace(/\/?>$/, "");
  const out = {};
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(body))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

// Replace one attribute's raw value (fn gets the raw value and returns the new raw value)
function rewriteAttr(text, name, fn) {
  const re = new RegExp("(\\s" + name + "\\s*=\\s*)(\"[^\"]*\"|'[^']*'|[^\\s>]+)", "i");
  const m = re.exec(text);
  if (!m) return text;
  const raw = m[2];
  const q = /^["']/.test(raw) ? raw[0] : '"';
  const val = /^["']/.test(raw) ? raw.slice(1, -1) : raw;
  return text.slice(0, m.index) + m[1] + q + fn(val) + q + text.slice(m.index + m[0].length);
}

// Set an attribute to an already HTML-encoded value; add it before the closing > if missing
function setAttr(text, name, encoded) {
  if (new RegExp("\\s" + name + "\\s*=", "i").test(text)) return rewriteAttr(text, name, () => encoded);
  return text.replace(/\s*(\/?>)$/, (_, end) => ` ${name}="${encoded}"${end}`);
}
const encAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const encText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------- JSON-LD in Arabic, built from the English blocks so the facts cannot drift ----------
function arJsonLd(en) {
  const o = JSON.parse(JSON.stringify(en));
  if (o["@type"] === "ProfessionalService") {
    const makesOffer = (o.makesOffer || []).map((offer) => {
      const enName = offer.itemOffered && offer.itemOffered.name;
      if (!Object.hasOwn(SERVICES_AR, enName)) throw new Error("No Arabic name in SERVICES_AR for the offer: " + enName);
      return { "@type": "Offer", itemOffered: { "@type": "Service", name: SERVICES_AR[enName] } };
    });
    return {
      ...o,
      name: AR_NAME,
      alternateName: AR_ALTERNATE_NAMES,
      url: ORIGIN + "/ar/",
      description: AR["meta.description"],
      knowsLanguage: ["ar", "en"],
      slogan: o.slogan ? TAGLINE_AR : undefined,
      makesOffer,
    };
  }
  if (o["@type"] === "WebSite") return { ...o, name: AR_NAME, alternateName: AR_ALTERNATE_NAMES, inLanguage: ["ar", "en"] };
  throw new Error("unexpected JSON-LD type: " + o["@type"]);
}

for (const [file, urlPath] of Object.entries(PAGES)) {
if (!fs.existsSync(path.join(SITE, file))) continue;
const src = fs.readFileSync(path.join(SITE, file), "utf8").replace(/\r\n/g, "\n");
const AR_URL = ORIGIN + "/ar" + (urlPath === "/" ? "/" : urlPath);
const EN_PATH = urlPath;
const AR_PATH = "/ar" + (urlPath === "/" ? "/" : urlPath);
const META = (/<html[^>]*\sdata-meta="([^"]+)"/.exec(src) || [])[1];
const META_TITLE = META ? "meta." + META + ".title" : "meta.title";
const META_DESC = META ? "meta." + META + ".description" : "meta.description";
// ---------- build ----------
const toks = tokenize(src);
const A = toks.map((t) => (t.t === "open" ? attrsOf(t.text) : null));
const edits = [];
const tagText = new Map();
const contentRanges = [];
let documentTitleDone = false;
const missing = new Set();
const inside = (pos) => contentRanges.some(([a, b]) => pos >= a && pos < b);
const modTag = (k, fn) => tagText.set(k, fn(tagText.has(k) ? tagText.get(k) : toks[k].text));
const translated = (key) => {
  if (AR[key] === undefined) { missing.add(key); return undefined; }
  return AR[key];
};
function closeOf(k) {
  const name = toks[k].name;
  let depth = 0;
  for (let j = k; j < toks.length; j++) {
    const t = toks[j];
    if (t.t === "open" && t.name === name) depth++;
    else if (t.t === "close" && t.name === name && --depth === 0) return j;
  }
  throw new Error("no closing </" + name + "> for the tag at " + toks[k].s);
}

// Visible English text that has no dictionary key. Translated here; review these before publishing.
const PLAIN_TEXT_AR = { "STRONGER TOGETHER": TAGLINE_AR };
for (let k = 0; k < toks.length; k++) {
  const t = toks[k];
  if (t.t !== "text" || inside(t.s)) continue;
  const raw = src.slice(t.s, t.e);
  const trimmed = raw.trim();
  if (PLAIN_TEXT_AR[trimmed] !== undefined) {
    const at = t.s + raw.indexOf(trimmed);
    edits.push({ s: at, e: at + trimmed.length, text: PLAIN_TEXT_AR[trimmed] });
  }
}

// 1. Text that has a data-i18n key: replace the element's content with the Arabic string
for (let k = 0; k < toks.length; k++) {
  const t = toks[k];
  if (t.t !== "open" || VOID.has(t.name) || A[k]["data-i18n"] === undefined) continue;
  const j = closeOf(k);
  for (let q = k + 1; q < j; q++) {
    if (A[q] && A[q]["data-i18n"] !== undefined) throw new Error("nested data-i18n inside " + A[k]["data-i18n"]);
  }
  contentRanges.push([t.e, toks[j].s]);
  const v = translated(A[k]["data-i18n"]);
  if (v !== undefined) edits.push({ s: t.e, e: toks[j].s, text: v });
}

// 2. Head, language, toggle and attribute translations; relative URLs become root-relative
const removed = []; // [start, end) ranges of markup that only exists for the English page
const EN = i18n.window.RAFAQ_I18N.en;
for (let k = 0; k < toks.length; k++) {
  const t = toks[k];
  if (t.t !== "open" || inside(t.s)) continue;
  const a = A[k];
  if (t.name === "html") {
    modTag(k, (x) => setAttr(setAttr(x, "lang", "ar"), "dir", "rtl"));
  }
  // Pictures marked only-en are English screenshots; the Arabic page drops them
  const classes = (a.class || "").split(/\s+/);
  if (classes.includes("only-en") && !classes.includes("only-ar")) {
    removed.push([t.s, toks[closeOf(k)].e]);
  }
  // The theme button's label is written in English in the markup, so translate it here
  if (a["aria-label"] !== undefined && (a["aria-label"] === EN["aria.themeLight"] || a["aria-label"] === EN["aria.themeDark"])) {
    const key = a["aria-label"] === EN["aria.themeLight"] ? "aria.themeLight" : "aria.themeDark";
    const v = translated(key);
    if (v !== undefined) modTag(k, (x) => setAttr(x, "aria-label", encAttr(v)));
  }
  if (a["data-i18n-aria"] !== undefined) {
    const v = translated(a["data-i18n-aria"]);
    if (v !== undefined) modTag(k, (x) => setAttr(x, "aria-label", encAttr(v)));
  }
  if (a["data-i18n-attr"] !== undefined) {
    for (const pair of a["data-i18n-attr"].split(",")) {
      const [attr, key] = pair.split(":").map((s) => s.trim());
      const v = translated(key);
      if (v !== undefined) modTag(k, (x) => setAttr(x, attr, encAttr(v)));
    }
  }
  if (t.name === "meta") {
    const kind = a.name ? "name:" + a.name : a.property ? "property:" + a.property : "";
    const metaKey = {
      "name:description": META_DESC,
      "property:og:description": META_DESC,
      "name:twitter:description": META_DESC,
      "property:og:title": META_TITLE,
      "name:twitter:title": META_TITLE,
    }[kind];
    if (metaKey) {
      const v = translated(metaKey);
      if (v !== undefined) modTag(k, (x) => setAttr(x, "content", encAttr(v)));
    }
    const fixed = {
      "property:og:url": AR_URL,
      "property:og:locale": "ar_AR",
      "property:og:locale:alternate": "en_US",
    }[kind];
    if (fixed) modTag(k, (x) => setAttr(x, "content", encAttr(fixed)));
  }
  if (t.name === "link" && a.rel === "canonical") {
    modTag(k, (x) => setAttr(x, "href", AR_URL));
  }
  // The document title is the first <title> without a data-i18n key (SVG titles carry their own key)
  if (t.name === "title" && a["data-i18n"] === undefined && !documentTitleDone) {
    documentTitleDone = true;
    const j = closeOf(k);
    const v = translated(META_TITLE);
    if (v !== undefined) edits.push({ s: t.e, e: toks[j].s, text: encText(v) });
  }
  if (t.name === "script" && a.type === "application/ld+json") {
    const raw = toks[k + 1];
    if (!raw || raw.t !== "raw") throw new Error("JSON-LD block without a body");
    const arBlock = arJsonLd(JSON.parse(src.slice(raw.s, raw.e)));
    edits.push({ s: raw.s, e: raw.e, text: "\n" + JSON.stringify(arBlock, null, 2) + "\n  " });
  }
  if (a.id === "lang-toggle") {
    modTag(k, (x) => setAttr(x, "data-alt-href", EN_PATH));
  }
  // The privacy links open the Arabic section of the policy, so they work without JavaScript too
  if (t.name === "a" && a.href === "/privacy.html") {
    modTag(k, (x) => setAttr(x, "href", "/privacy.html#arabic"));
  }
  // Links to our own English pages lead to the Arabic copy of the same page
  if (t.name === "a" && a.href !== undefined) {
    const m = /^(\/(?:services(?:\/[a-z]+)?|about|work\/elderlymed|work\/jude|work\/oil-discovery)?)(#.*)?$/.exec(a.href);
    if (m && !a.href.startsWith("/ar")) modTag(k, (x) => setAttr(x, "href", encAttr("/ar" + m[1] + (m[2] || ""))));
  }
  for (const attr of ["src", "href", "srcset"]) {
    if (a[attr] === undefined) continue;
    const isRelative = (v) => v && !/^(\/|#|https?:|mailto:|tel:|data:|javascript:)/.test(v);
    if (attr === "srcset") {
      if (a.srcset.split(",").some((c) => isRelative(c.trim().split(/\s+/)[0]))) {
        modTag(k, (x) => rewriteAttr(x, "srcset", (v) => v.split(",").map((c) => {
          const c2 = c.trim();
          return isRelative(c2.split(/\s+/)[0]) ? "/" + c2 : c2;
        }).join(", ")));
      }
    } else if (isRelative(a[attr])) {
      modTag(k, (x) => rewriteAttr(x, attr, (v) => "/" + v));
    }
  }
}

for (const [k, text] of tagText) {
  if (inside(toks[k].s)) throw new Error("tag edit inside translated content at " + toks[k].s);
  if (removed.some(([a, b]) => toks[k].s >= a && toks[k].s < b)) continue;
  edits.push({ s: toks[k].s, e: toks[k].e, text });
}
for (const [a, b] of removed) edits.push({ s: a, e: b, text: "" });
edits.sort((x, y) => x.s - y.s);
for (let i = 1; i < edits.length; i++) {
  if (edits[i].s < edits[i - 1].e) throw new Error("overlapping edits at " + edits[i].s + " prev=[" + edits[i - 1].s + "," + edits[i - 1].e + ") " + JSON.stringify(src.slice(edits[i - 1].s, edits[i - 1].e).slice(0, 120)) + " / " + JSON.stringify(src.slice(edits[i].s, edits[i].e).slice(0, 120)));
}
let out = "";
let pos = 0;
for (const ed of edits) {
  out += src.slice(pos, ed.s) + ed.text;
  pos = ed.e;
}
out += src.slice(pos);
out = out.replace(/\n/g, "\r\n");

const outFile = path.join(SITE, "ar", file);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, out);
console.log("== ar/" + file);

// ---------- report: English text that is still visible on the Arabic page ----------
// Read from the output, not the source, so it lists what the Arabic page really contains.
// Hidden English (the only-en pictures) is gone from the output, so it is not listed.
{
  const outText = out.replace(/\r\n/g, "\n"); // positions below refer to this text
  const outToks = tokenize(outText);
  const outAttrs = outToks.map((t) => (t.t === "open" ? attrsOf(t.text) : null));
  const stack = [];
  const leftovers = [];
  for (let k = 0; k < outToks.length; k++) {
    const t = outToks[k];
    if (t.t === "open" && !VOID.has(t.name)) stack.push(t.name);
    if (t.t === "close" && stack.length && stack[stack.length - 1] === t.name) stack.pop();
    const hidden = stack.some((n) => n === "title" || n === "script" || n === "style");
    if (t.t === "text" && !hidden) {
      const v = outText.slice(t.s, t.e).replace(/\s+/g, " ").trim();
      if (/[A-Za-z]{3,}/.test(v)) leftovers.push(v.slice(0, 100));
    }
    if (t.t === "open" && outAttrs[k].alt && /[A-Za-z]{3,}/.test(outAttrs[k].alt)) leftovers.push("alt=" + outAttrs[k].alt.slice(0, 100));
  }
  console.log("content replaced:", contentRanges.length, "| tag edits:", tagText.size);
  console.log("missing Arabic keys:", [...missing].join(", ") || "none");
  console.log("English text visible on the Arabic page (brand names and product names are expected):");
  for (const l of leftovers) console.log("  -", l);
}

}
