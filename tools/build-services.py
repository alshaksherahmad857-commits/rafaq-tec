#!/usr/bin/env python3
"""Builds the Services overview (public/services.html) and one page per service (public/services/<id>.html).

English text lives in the pages; Arabic text for every key used here is written to public/js/i18n.js
(the block between the "services pages" markers). Run it after changing the copy below, then run
`node tools/build-ar.mjs` to build the Arabic pages.
"""
import html, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent / "public"

ICON = {
    "code": '<path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12"/>',
    "phone": '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    "cart": '<path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L20.5 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
    "pen": '<path d="M4 20l4-1 11-11-3-3L5 16l-1 4z"/><path d="M14 6l3 3"/>',
    "spark": '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    "cloud": '<path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.5 4.3 4.3 0 0 0 7 18z"/>',
    "search": '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    "wrench": '<path d="M14.5 6.5a4 4 0 0 0 5 5l-8.8 8.8a2.1 2.1 0 0 1-3-3l8.8-8.8z"/><path d="M14.5 6.5L17 4l3 3-2.5 2.5"/>',
    "map": '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
    "layout": '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M9 9v11"/>',
    "check": '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    "rocket": '<path d="M12 15l-3-3c1.5-4.5 4.5-8 10-9-1 5.5-4.5 8.5-9 10zM9 12l-4 1-2 3 4 1M12 15l-1 4 3 2 1-4"/>',
    "chart": '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    "shield": '<path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
    "bolt": '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
    "bell": '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0"/>',
    "users": '<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9.5" r="2.5"/><path d="M3 19.5c.6-3.3 3-5.2 6-5.2s5.4 1.9 6 5.2M15.5 14.6c2.6-.3 4.8 1.2 5.5 4.4"/>',
    "db": '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
    "chat": '<path d="M4 5h16v11H9l-5 4z"/>',
    "lock": '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    "refresh": '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
    "eye": '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    "card": '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/>',
    "box": '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5v-9z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
    "truck": '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    "target": '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
}


def ic(name):
    return f'<svg viewBox="0 0 24 24" aria-hidden="true">{ICON[name]}</svg>'


AR = {}


def t(key, en, ar, tag="span", cls=""):
    """An element with English text and its data-i18n key; the Arabic goes to the dictionary."""
    AR[key] = ar
    c = f' class="{cls}"' if cls else ""
    return f'<{tag}{c} data-i18n="{key}">{html.escape(en, quote=False)}</{tag}>'


# ---------------------------------------------------------------- the services
# id, menu group, icon, title key (exists), tagline, "what you get" x4, steps x4, projects to show, visual
S = [
    dict(id="web", ic="code", tk="sv.web.t", en="Web development", ar="تطوير المواقع",
         tag=("Fast, clear websites that turn visitors into customers.", "مواقع سريعة وواضحة تحوّل الزوار إلى عملاء."),
         get=[("layout", "Company websites", "مواقع الشركات"), ("chart", "Web apps and dashboards", "تطبيقات ويب ولوحات تحكم"),
              ("globe", "Arabic and English", "عربي وإنجليزي"), ("bolt", "Fast on every phone", "سريعة على كل هاتف")],
         steps=[("map", "Plan the pages", "نخطط الصفحات"), ("pen", "Design every screen", "نصمم كل شاشة"),
                ("code", "Build and test", "نبني ونختبر"), ("rocket", "Launch and measure", "نطلق ونتابع")],
         proof=["elderlymed", "jude"], vis="web"),
    dict(id="mobile", ic="phone", tk="sv.mobile.t", en="Mobile app development", ar="تطوير تطبيقات الجوال",
         tag=("iOS and Android apps people enjoy using.", "تطبيقات iOS و Android يستمتع الناس باستخدامها."),
         get=[("phone", "iOS and Android", "iOS و Android"), ("layout", "Admin dashboard", "لوحة تحكم"),
              ("bell", "Notifications", "إشعارات"), ("rocket", "App Store and Google Play", "App Store و Google Play")],
         steps=[("users", "Map the user journey", "نرسم رحلة المستخدم"), ("pen", "Clickable prototype", "نموذج قابل للتجربة"),
                ("code", "Build with Flutter", "نبني بـ Flutter"), ("rocket", "Publish and support", "ننشر وندعم")],
         proof=[], vis="mobile"),
    dict(id="ecommerce", ic="cart", tk="sv.ecommerce.t", en="E-commerce", ar="المتاجر الإلكترونية",
         tag=("Online stores that sell day and night.", "متاجر أونلاين تبيع ليلًا ونهارًا."),
         get=[("box", "Catalogue and filters", "كتالوج وفلاتر"), ("cart", "Simple checkout", "دفع سهل"),
              ("card", "Cash on delivery or online", "الدفع عند الاستلام أو أونلاين"), ("chart", "Orders dashboard", "لوحة الطلبات")],
         steps=[("map", "Plan products and delivery", "نخطط المنتجات والتوصيل"), ("pen", "Design the store", "نصمم المتجر"),
                ("code", "Build and connect payments", "نبني ونربط الدفع"), ("rocket", "Launch and grow", "نطلق وننمو")],
         proof=["elderlymed", "jude"], vis="ecommerce"),
    dict(id="uiux", ic="pen", tk="sv.uiux.t", en="UI/UX design", ar="تصميم UI/UX",
         tag=("Interfaces that feel obvious from the first tap.", "واجهات واضحة من أول لمسة."),
         get=[("users", "User research", "بحث المستخدمين"), ("layout", "Wireframes", "مخططات أولية"),
              ("spark", "Design system", "نظام تصميم"), ("eye", "Clickable prototype", "نموذج قابل للتجربة")],
         steps=[("users", "Understand your users", "نفهم مستخدميك"), ("map", "Sketch the flow", "نرسم المسار"),
                ("pen", "Design the screens", "نصمم الشاشات"), ("check", "Test with people", "نختبر مع الناس")],
         proof=["elderlymed", "jude", "oil"], vis="uiux"),
    dict(id="ai", ic="spark", tk="sv.ai.t", en="AI and machine learning", ar="الذكاء الاصطناعي وتعلم الآلة",
         tag=("AI built on your own data, by our own engineers.", "ذكاء اصطناعي مبني على بياناتك، يطوّره مهندسونا."),
         get=[("chat", "Chatbots on your data", "شات بوت على بياناتك"), ("target", "Predictions", "تنبؤات"),
              ("chart", "Data dashboards", "لوحات بيانات"), ("refresh", "Task automation", "أتمتة المهام")],
         steps=[("db", "Study your data", "ندرس بياناتك"), ("spark", "Train a model", "ندرّب النموذج"),
                ("check", "Test the accuracy", "نختبر الدقة"), ("code", "Connect it to your product", "نربطه بمنتجك")],
         proof=[], vis="ai"),
    dict(id="cloud", ic="cloud", tk="sv.cloud.t", en="Cloud and hosting", ar="الاستضافة والسحابة",
         tag=("Your product online, fast and backed up.", "منتجك أونلاين، سريع ومحفوظ."),
         get=[("rocket", "Deployment", "النشر"), ("db", "Automatic backups", "نسخ احتياطي تلقائي"),
              ("eye", "Uptime monitoring", "مراقبة التشغيل"), ("lock", "SSL and security", "SSL وحماية")],
         steps=[("map", "Choose the setup", "نختار الإعداد"), ("rocket", "Deploy", "ننشر"),
                ("eye", "Monitor", "نراقب"), ("chart", "Scale when needed", "نوسّع عند الحاجة")],
         proof=[], vis="cloud"),
    dict(id="seo", ic="search", tk="sv.seo.t", en="SEO", ar="تحسين الظهور في البحث",
         tag=("Be found when customers search.", "ليجدك العملاء عندما يبحثون."),
         get=[("code", "Technical SEO", "SEO تقني"), ("bolt", "Fast pages", "صفحات سريعة"),
              ("pen", "Search-ready content", "محتوى جاهز للبحث"), ("chart", "Google Search Console", "Google Search Console")],
         steps=[("search", "Audit the site", "نفحص الموقع"), ("wrench", "Fix what holds it back", "نصلح ما يعيقه"),
                ("pen", "Publish useful pages", "ننشر صفحات مفيدة"), ("chart", "Track the results", "نتابع النتائج")],
         proof=[], vis="seo"),
    dict(id="support", ic="wrench", tk="sv.support.t", en="Maintenance and support", ar="الصيانة والدعم",
         tag=("We keep your product running after launch.", "نُبقي منتجك يعمل بعد الإطلاق."),
         get=[("wrench", "Bug fixes", "إصلاح الأخطاء"), ("refresh", "Updates", "تحديثات"),
              ("shield", "Security patches", "تحديثات الحماية"), ("spark", "Small improvements", "تحسينات صغيرة")],
         steps=[("eye", "Watch", "نراقب"), ("bell", "You report, we reply", "تبلّغنا ونرد"),
                ("wrench", "Fix", "نصلح"), ("spark", "Improve", "نحسّن")],
         proof=[], vis="support"),
]

PROJ = {
    "elderlymed": dict(name="Elderlymed Medical", href="/work/elderlymed", bg="#0f3f3d",
                       laptop="/assets/cases/screen-elderlymed-desktop.webp", lw=960, lh=1476,
                       phone="/assets/cases/screen-elderlymed-phone.webp", pw=420, ph=908, sb="#0e0f10",
                       key="cs.elder.card", en="A bilingual store for medical supplies that takes orders day and night across Jordan."),
    "jude": dict(name="JUDE Boutique", href="/work/jude", bg="#f4dbe1",
                 laptop="/assets/cases/screen-jude-desktop.webp", lw=960, lh=1695,
                 phone="/assets/cases/screen-jude-phone.webp", pw=420, ph=1830, sb="#f5e5ea",
                 key="cs.jude.card", en="A modest fashion store where customers in Jordan and the Gulf order in minutes and pay on delivery."),
    # Design only (Figma, desktop screens, no phone version), so it shows a laptop alone and a label
    "oil": dict(name="Oil Discovery", href="/work/oil-discovery", bg="#294653",
                laptop="/assets/cases/screen-oil-desktop.webp?v=2", lw=1280, lh=1925, phone=None, figma=True,
                key="cs.oil.card", en="A UI/UX design we made in Figma for an Arabic oil atlas. Design only, with no coding."),
}
FIG = ('<svg class="fig-i" viewBox="0 0 38 57" aria-hidden="true"><path fill="#1abcfe" d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z"/>'
       '<path fill="#0acf83" d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z"/><path fill="#ff7262" d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19z"/>'
       '<path fill="#f24e1e" d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z"/><path fill="#a259ff" d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z"/></svg>')
FIG_BADGE = f'<span class="fig-badge">{FIG}<span data-i18n="tag.figma">UI/UX design only, in Figma</span></span>'


def devices(p, lazy=True):
    """A MacBook and an iPhone showing a project; the screens scroll on their own."""
    ld = ' loading="lazy"' if lazy else ""
    solo = not p.get("phone")
    phone = "" if solo else (f'<div class="hv-phone"><div class="hv-phone-screen" style="--sb:{p["sb"]}"><span class="hv-notch"></span>'
                             f'<img class="hv-shot is-on" src="{p["phone"]}" width="{p["pw"]}" height="{p["ph"]}" alt=""{ld} decoding="async"></div></div>')
    return (f'<div class="hv{" hv-solo" if solo else ""}"><div class="hv-stage">'
            f'<div class="hv-laptop"><div class="hv-lid"><span class="hv-cam"></span><div class="hv-screen">'
            f'<img class="hv-shot is-on" src="{p["laptop"]}" width="{p["lw"]}" height="{p["lh"]}" alt=""{ld} decoding="async"></div></div><div class="hv-base"></div></div>'
            f'{phone}</div></div>')


# ---------------------------------------------------------------- the illustrations, one per service
def vis(kind):
    if kind == "web":
        inner = ('<div class="vx-win vx-main"><div class="vx-bar"><i></i><i></i><i></i><b></b></div>'
                 '<div class="vx-page"><div class="vx-nav"><span></span><span></span><span></span><span></span></div>'
                 '<div class="vx-hero"><div><span class="l1"></span><span class="l2"></span><span class="l3"></span><em></em></div><div class="vx-img"></div></div>'
                 '<div class="vx-cards"><span></span><span></span><span></span></div></div>'
                 '<svg class="vx-cursor" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z"/></svg></div>'
                 f'<div class="vx-toast vx-t1"><span class="vx-dot ok"></span>{t("vx.fast", "Loads in a blink", "يفتح بلمح البصر")}</div>'
                 f'<div class="vx-chip vx-c1">{ic("globe")}<b>AR · EN</b></div>')
    elif kind == "mobile":
        inner = ('<div class="vx-phone"><span class="vx-island"></span><div class="vx-app">'
                 f'<div class="vx-app-h"><span></span>{t("vx.hello", "Hello, Sara", "أهلًا سارة")}</div>'
                 '<div class="vx-app-card big"></div><div class="vx-app-row"><span></span><span></span></div>'
                 '<div class="vx-app-row"><span></span><span></span></div>'
                 f'<div class="vx-app-btn">{t("vx.booknow", "Book now", "احجز الآن")}</div></div></div>'
                 f'<div class="vx-toast vx-t1">{ic("bell")}{t("vx.notif", "Your order is on the way", "طلبك في الطريق")}</div>'
                 '<div class="vx-chip vx-c1"><b>iOS</b></div><div class="vx-chip vx-c2"><b>Android</b></div>')
    elif kind == "ecommerce":
        inner = ('<div class="vx-win vx-main"><div class="vx-bar"><i></i><i></i><i></i><b></b>'
                 f'<span class="vx-cart">{ic("cart")}<em class="vx-count"><span>1</span><span>2</span><span>3</span></em></span></div>'
                 '<div class="vx-shop">' + "".join(
                     f'<div class="vx-prod p{i}"><div class="vx-pimg"></div><span></span><span class="pr"></span><em></em></div>' for i in range(1, 4)) +
                 '</div></div>'
                 f'<div class="vx-toast vx-t1"><span class="vx-dot ok"></span>{t("vx.order", "New order confirmed", "تم تأكيد طلب جديد")}</div>'
                 f'<div class="vx-chip vx-c1">{ic("truck")}<b>{t("vx.cod", "Cash on delivery", "الدفع عند الاستلام")}</b></div>')
    elif kind == "uiux":
        inner = ('<div class="vx-win vx-main vx-ux"><div class="vx-bar"><i></i><i></i><i></i><b></b></div>'
                 '<div class="vx-wire"><span class="w1"></span><span class="w2"></span><span class="w3"></span><span class="w4"></span><span class="w5"></span></div>'
                 '<div class="vx-design"><div class="d-hero"><span></span><span></span><em></em></div><div class="d-row"><i></i><i></i><i></i></div></div>'
                 '<span class="vx-wipe"></span></div>'
                 '<div class="vx-swatches"><i style="background:#016cf0"></i><i style="background:#09ddec"></i><i style="background:#54efe4"></i><i style="background:#011940"></i><b>Aa</b></div>')
    elif kind == "ai":
        inner = ('<div class="vx-chat vx-main">'
                 f'<div class="vx-msg me">{t("vx.q", "Which product suits my mother?", "أي منتج يناسب والدتي؟")}</div>'
                 '<div class="vx-msg bot typing"><i></i><i></i><i></i></div>'
                 f'<div class="vx-msg bot ans">{t("vx.a", "Here are three good options, with prices and delivery times.", "هذه ثلاثة خيارات مناسبة، مع الأسعار ومدة التوصيل.")}</div></div>'
                 '<svg class="vx-net" viewBox="0 0 200 140" aria-hidden="true"><g class="ln"><path d="M20 30L80 20M20 30L80 70M20 30L80 120M20 110L80 20M20 110L80 70M20 110L80 120M80 20L140 45M80 70L140 45M80 120L140 45M80 20L140 100M80 70L140 100M80 120L140 100M140 45L185 72M140 100L185 72"/></g>'
                 '<g class="nd"><circle cx="20" cy="30" r="6"/><circle cx="20" cy="110" r="6"/><circle cx="80" cy="20" r="6"/><circle cx="80" cy="70" r="6"/><circle cx="80" cy="120" r="6"/><circle cx="140" cy="45" r="6"/><circle cx="140" cy="100" r="6"/><circle cx="185" cy="72" r="7"/></g></svg>')
    elif kind == "cloud":
        inner = ('<div class="vx-card vx-main vx-servers">' + "".join(
            f'<div class="vx-srv"><span class="vx-dot ok"></span><span class="bar"></span><span class="bar s"></span><b>{n}</b></div>' for n in ("api", "web", "db")) +
            '<div class="vx-uptime">' + "<i></i>" * 30 + '</div></div>'
            f'<div class="vx-toast vx-t1">{ic("db")}{t("vx.backup", "Backup done", "تم النسخ الاحتياطي")}</div>'
            f'<div class="vx-chip vx-c1">{ic("lock")}<b>SSL</b></div>')
    elif kind == "seo":
        inner = ('<div class="vx-card vx-main vx-search">'
                 f'<div class="vx-sbox">{ic("search")}<span class="vx-type">{t("vx.query", "software company in Jordan", "شركة برمجيات في الأردن")}</span></div>'
                 '<div class="vx-results"><div class="vx-res r1"><span></span><span class="s"></span></div><div class="vx-res r2"><span></span><span class="s"></span></div>'
                 f'<div class="vx-res mine"><b>{t("vx.yoursite", "Your website", "موقعك")}</b><span class="s"></span></div></div></div>'
                 f'<div class="vx-chip vx-c1">{ic("chart")}<b>#1</b></div>')
    else:  # support
        inner = ('<div class="vx-card vx-main vx-list">' + "".join(
            f'<div class="vx-task k{i}"><span class="vx-tick">{ic("check")}</span>{t(k, en, ar)}</div>' for i, (k, en, ar) in enumerate([
                ("vx.k1", "Security update", "تحديث الحماية"), ("vx.k2", "Fix the checkout bug", "إصلاح خطأ الدفع"),
                ("vx.k3", "New banner on the home page", "بانر جديد في الرئيسية"), ("vx.k4", "Monthly backup check", "فحص النسخ الشهري")], 1)) +
            '</div>'
            f'<div class="vx-toast vx-t1"><span class="vx-dot ok"></span>{t("vx.allok", "All systems running", "كل الأنظمة تعمل")}</div>')
    return f'<div class="vx vx-{kind}" aria-hidden="true"><div class="vx-glow"></div>{inner}</div>'


# ---------------------------------------------------------------- page shell
shell_src = (ROOT / "about.html").read_text()
HEAD, rest = shell_src.split('  <main id="main-content">', 1)
FOOT = rest.split("  </main>", 1)[1]


def page_head(path, meta, title_en, desc_en, title_ar, desc_ar):
    h = HEAD
    h = h.replace('data-meta="about"', f'data-meta="{meta}"')
    h = h.replace("https://rafaqtech.com/ar/about", "https://rafaqtech.com/ar" + path)
    h = h.replace("https://rafaqtech.com/about", "https://rafaqtech.com" + path)
    h = h.replace('data-alt-href="/ar/about"', f'data-alt-href="/ar{path}"')
    full = f"{title_en} | Rafaq Technology For Website Design Co"
    h = re.sub(r"<title>[^<]*</title>", f"<title>{html.escape(full)}</title>", h)
    h = re.sub(r'(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*"', lambda m: m.group(1) + html.escape(full) + '"', h)
    h = re.sub(r'(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*"', lambda m: m.group(1) + html.escape(desc_en) + '"', h)
    AR[f"meta.{meta}.title"] = f"{title_ar} | شركة رفق التقنية لتصميم المواقع الالكترونية"
    AR[f"meta.{meta}.description"] = desc_ar
    EN[f"meta.{meta}.title"] = full
    EN[f"meta.{meta}.description"] = desc_en
    return h


EN = {}
ARROW = '<svg class="arrow-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
BOOK = f'<a class="btn btn-primary btn-lg magnetic" href="/#booking"><span data-i18n="h2.cta1">Book a consultation</span>{ARROW}</a>'
CTA = ('    <section class="section tight">\n      <div class="container">\n        <div class="cta-band reveal">\n          <div>\n'
       '            <h2 data-i18n="cta.t">Have a project in mind?</h2>\n'
       '            <p data-i18n="cta.d">Book a consultation and tell us what you want to build. We will reply with a clear plan and price.</p>\n'
       '          </div>\n          <a class="btn btn-lg" href="/#booking" data-i18n="h2.cta1">Book a consultation</a>\n        </div>\n      </div>\n    </section>\n')


def service_page(s):
    k = "svp." + s["id"]
    AR[k + ".tag"] = s["tag"][1]
    parts = []
    parts.append(f'''    <section class="svp-hero">
      <div class="container svp-hero-in">
        <div class="svp-copy">
          <ol class="crumbs" aria-label="Breadcrumb" data-i18n-aria="aria.crumbs"><li><a href="/" data-i18n="cr.home">Home</a></li><li><a href="/services" data-i18n="nav.services">Services</a></li><li aria-current="page" data-i18n="{s["tk"]}">{s["en"]}</li></ol>
          <span class="svp-ic">{ic(s["ic"])}</span>
          <h1 data-i18n="{s["tk"]}">{s["en"]}</h1>
          <p class="lead" data-i18n="{k}.tag">{html.escape(s["tag"][0])}</p>
          <div class="page-actions">{BOOK}</div>
        </div>
        <div class="svp-visual">{vis(s["vis"])}</div>
      </div>
    </section>
''')
    gets = "".join(f'<li class="svp-get">{ic(i)}{t(f"{k}.g{n}", en, ar, "b")}</li>' for n, (i, en, ar) in enumerate(s["get"], 1))
    parts.append(f'''    <section class="section tight">
      <div class="container">
        <h2 class="section-title center reveal">{t("svp.get.t", "What you get", "ماذا تحصل")}</h2>
        <ul class="svp-gets stagger">{gets}</ul>
      </div>
    </section>
''')
    steps = "".join(
        f'<li class="svp-step"><span class="svp-step-n">{n:02d}</span><span class="svp-step-ic">{ic(i)}</span>{t(f"{k}.s{n}", en, ar, "b")}</li>'
        for n, (i, en, ar) in enumerate(s["steps"], 1))
    parts.append(f'''    <section class="section svp-how">
      <div class="container">
        <h2 class="section-title center reveal">{t("svp.how.t", "How we work on it", "كيف نعمل عليه")}</h2>
        <ol class="svp-steps stagger"><span class="svp-line" aria-hidden="true"><i></i></span>{steps}</ol>
      </div>
    </section>
''')
    if s["proof"]:
        cards = "".join(
            f'<a class="svp-proof reveal" href="{PROJ[p]["href"]}"><div class="proj-stage" style="--pbg:{PROJ[p]["bg"]}">{devices(PROJ[p])}</div>'
            f'<span class="svp-proof-t"><b>{PROJ[p]["name"]}{FIG_BADGE if PROJ[p].get("figma") else ""}</b><span class="case-link"><span data-i18n="cs.read">See the project</span>{ARROW}</span></span></a>'
            for p in s["proof"])
        parts.append(f'''    <section class="section tight">
      <div class="container">
        <h2 class="section-title center reveal">{t("svp.proof.d", "Designed by us", "من تصميمنا") if s["id"] == "uiux" else t("svp.proof.t", "Built by us", "من أعمالنا")}</h2>
        <div class="svp-proofs{" n3" if len(s["proof"]) == 3 else ""}">{cards}</div>
      </div>
    </section>
''')
    parts.append(CTA)
    others = "".join(f'<a class="svp-other" href="/services/{o["id"]}"><span class="svp-ic sm">{ic(o["ic"])}</span><b data-i18n="{o["tk"]}">{o["en"]}</b>{ARROW}</a>'
                     for o in S if o["id"] != s["id"])
    parts.append(f'''    <section class="section tight" style="padding-top:0">
      <div class="container">
        <h2 class="svp-others-t reveal">{t("svp.more.t", "More services", "خدمات أخرى")}</h2>
        <div class="svp-others stagger">{others}</div>
      </div>
    </section>
''')
    head = page_head(f"/services/{s['id']}", f"svc-{s['id']}", s["en"], s["tag"][0], s["ar"], s["tag"][1])
    return head + '  <main id="main-content">\n' + "".join(parts) + "  </main>" + FOOT


def overview():
    tiles = "".join(
        f'<a class="svo-tile" href="/services/{s["id"]}"><span class="svp-ic">{ic(s["ic"])}</span>'
        f'<b data-i18n="{s["tk"]}">{s["en"]}</b><span data-i18n="svp.{s["id"]}.tag">{html.escape(s["tag"][0])}</span>'
        f'<span class="svo-go">{ARROW}</span></a>' for s in S)
    body = f'''    <section class="svp-hero svo-hero">
      <div class="container">
        <ol class="crumbs" aria-label="Breadcrumb" data-i18n-aria="aria.crumbs"><li><a href="/" data-i18n="cr.home">Home</a></li><li aria-current="page" data-i18n="nav.services">Services</li></ol>
        <h1 data-i18n="sv.h1">Software services for growing businesses</h1>
        <p class="lead">{t("svo.lead", "One team, from the first design to launch and support. Pick a service to see how we work on it.", "فريق واحد، من أول تصميم حتى الإطلاق والدعم. اختر خدمة لترى كيف نعمل عليها.")}</p>
        <div class="page-actions">{BOOK}</div>
      </div>
    </section>
    <section class="section tight">
      <div class="container">
        <div class="svo-grid stagger">{tiles}</div>
      </div>
    </section>
''' + CTA
    head = page_head("/services", "services", "Services", "Web development, mobile apps, e-commerce, UI/UX design, AI, cloud, SEO and support, by one team in Jordan.",
                     "الخدمات", "تطوير المواقع وتطبيقات الجوال والمتاجر الإلكترونية وتصميم UI/UX والذكاء الاصطناعي والاستضافة وتحسين البحث والدعم، بفريق واحد في الأردن.")
    return head + '  <main id="main-content">\n' + body + "  </main>" + FOOT


if __name__ == "__main__":
    (ROOT / "services").mkdir(exist_ok=True)
    for s in S:
        (ROOT / "services" / f"{s['id']}.html").write_text(service_page(s))
    (ROOT / "services.html").write_text(overview())
    # Arabic (and the English the scripts read) for every key above
    i18n = ROOT / "js" / "i18n.js"
    src = i18n.read_text()
    START, END = "/* services pages: start */", "/* services pages: end */"
    if START in src:
        src = src[: src.index(START)] + src[src.index(END) + len(END) + 1:]
    fmt = lambda o: json.dumps(o, ensure_ascii=False, indent=1)
    block = f"{START}\nObject.assign(window.RAFAQ_I18N.ar, {fmt(AR)});\nObject.assign(window.RAFAQ_I18N.en, {fmt(EN)});\n{END}\n"
    i18n.write_text(src.rstrip("\n") + "\n" + block)
    print("pages:", len(S) + 1, "| arabic keys:", len(AR))
