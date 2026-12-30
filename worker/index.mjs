// The part of shipshapek8s.com that is not a static file. Cloudflare serves
// everything in web/ itself and calls this for any other path:
//
//   GET  /buy/pack, /buy/team      sends the buyer to Stripe
//   GET  /claim?session_id=cs_...  checks the payment and unlocks the browser
//   GET  /pack/pack.js             the Upgrade Pack itself, only for a browser
//                                  with a paid order
//   POST /v1/license               swaps a Team token for a 24-hour licence
//
// The Upgrade Pack's code is not in web/ and not in this repository. It is in a
// second Worker that has no address of its own (PACK below), so the check in
// packScript is the only way to it. It then runs in the buyer's browser: what
// they paste is never sent here, and the page's Content-Security-Policy blocks
// every request that scripts could make.
//
// Stripe is the only record of who paid, so there are no customer details here
// to lose. The one thing kept is how many browsers each unlock link has opened.
//
// Settings (Cloudflare dashboard, Workers, shipshape, Settings, Variables):
//   PACK_CHECKOUT_URL      Stripe Payment Link for the Upgrade Pack
//   TEAM_CHECKOUT_URL      Stripe Payment Link for the Team plan, optional
//   STRIPE_API_KEY         secret: a key that can only read Checkout Sessions,
//                          Payment Links, PaymentIntents and Charges, and for
//                          the Team plan Subscriptions
//   SHIPSHAPE_PRIVATE_KEY  secret, Team plan only: from shipshape keygen
//   SUPPORT_EMAIL          shown when something needs a person
//   TEST_CHECKOUT          any value lets Stripe's practice keys and links work.
//                          Never on the real site
//   PACK, UNLOCKS, LOOKUPS the Upgrade Pack, the link counts and the rate limit,
//                          from wrangler.jsonc

const DAY = 86400;
const PACK_DAYS = 365;
const TEAM_BROWSER_DAYS = 35; // a Team buyer reopens the claim link each month
const LICENCE_HOURS = 24;
const CHECK_HOURS = 24;       // how long Stripe's answer about an order counts,
const GRACE_DAYS = 14;        // and for how long while Stripe cannot be reached
const BROWSERS = 50;          // how many browsers one unlock link opens

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (path === "/buy/pack" || path === "/buy/team") return get(request) || await buy(url, env, path.slice(5));
      if (path === "/claim") return get(request) || await claim(url, env, request);
      if (path === "/pack/pack.js") return get(request) || await packScript(env, request.headers, url.host);
      if (path === "/v1/license") return await licence(request, env);
    } catch (e) {
      console.log(JSON.stringify({ event: "error", path, message: String(e && e.message) }));
      return page(env, 503, "This did not work", `<p>Something failed on our side. Nothing was charged by this page. Try again in a minute.</p>${help(env)}`);
    }
    const missing = env.ASSETS && await env.ASSETS.fetch(new Request(new URL("/404", url)));
    return missing && missing.ok ? new Response(missing.body, { status: 404, headers: missing.headers }) : page(env, 404, "There is no page here", `<p><a href="/">Go to the checker</a></p>`);
  }
};

// In Stripe's practice account anyone can "pay" with a made-up card. So its keys
// (rk_test_...) and links (/test_...) count as not set, or a mix-up between the
// two accounts would give the Pack away. A full secret key (sk_...) counts as not
// set either: it can move money, and all this site has to do is read.
function setting(env, name) {
  const value = (env[name] || "").trim();
  return /^sk_/.test(value) || /[_/]test_/.test(value) && !env.TEST_CHECKOUT ? "" : value;
}
// Every lookup is a request to Stripe, which allows only so many a second for
// the whole account. This keeps one visitor from using them all up.
async function tooMany(env, headers) {
  const ip = headers.get("CF-Connecting-IP") || "";
  // One IPv6 connection owns a whole /64, so that part of the address counts.
  const who = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
  return !!env.LOOKUPS && !(await env.LOOKUPS.limit({ key: who || "unknown" })).success;
}

function get(request) {
  return request.method === "GET" || request.method === "HEAD" ? null : new Response("method not allowed\n", { status: 405, headers: { Allow: "GET, HEAD" } });
}

/* Buying */

async function buy(url, env, plan) {
  // Never take money before the purchase can be unlocked and there is something
  // to deliver.
  const ready = setting(env, "STRIPE_API_KEY") && (plan === "pack" || env.SHIPSHAPE_PRIVATE_KEY) && await packCode(env);
  const link = ready ? checkout(env, plan) : null, from = (url.searchParams.get("from") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
  // One line per click, with no visitor details: enough to see which button sells.
  console.log(JSON.stringify({ event: "buy", plan, from, open: !!link }));
  if (!link) return page(env, 503, "Checkout is not open yet", `<p>The ${plan === "team" ? "Team plan" : "Upgrade Pack"} is about to go on sale. Email ${support(env)} and you will hear as soon as it does.</p><p><a href="/">Back to the checker</a></p>`);
  const to = new URL(link);
  if (from) to.searchParams.set("client_reference_id", from);
  return new Response(null, { status: 302, headers: { Location: to.href, "Cache-Control": "no-store" } });
}
function checkout(env, plan) {
  const link = setting(env, plan === "team" ? "TEAM_CHECKOUT_URL" : "PACK_CHECKOUT_URL");
  return /^https:\/\//.test(link) ? link : null;
}

/* After paying */

async function claim(url, env, request) {
  const id = url.searchParams.get("session_id") || "", headers = request.headers;
  if (!/^cs_(live|test)_[A-Za-z0-9]{10,250}$/.test(id)) return page(env, 400, "This link is not complete", `<p>Use the whole link from the page you saw after paying. It contains <code>session_id=cs_</code> and a long code.</p>${help(env)}`);
  if (!setting(env, "STRIPE_API_KEY")) return unavailable(env);
  if (await tooMany(env, headers)) return page(env, 429, "Too many tries", `<p>Wait a minute, then open the link again.</p>${help(env)}`);
  const o = await orderOf(env, id), h = await heldOrder(env, headers), mine = !!h && h.id === id;
  // The browser that this order opened is locked again, any other one is left alone.
  const lock = { cookies: mine ? LOCKED : [] };
  const closed = (status, title, why) => page(env, status, title, `<p>${why} The free checker is still there for you.</p><p><a class="button" href="/">Open the checker</a></p>${help(env)}`, lock);
  if (o.state === "unknown") return page(env, 404, "We cannot find this purchase", `<p>Check that you copied the whole link.</p>${help(env)}`);
  if (o.state === "unavailable") return unavailable(env);
  if (o.state === "other") return page(env, 404, "This purchase is not for Shipshape", help(env));
  if (o.state === "pending") return page(env, 202, "Your payment is still going through", `<p>Some payment methods take a while. This page checks again on its own, and you can also come back to the same link later.</p>${help(env)}`, { refresh: 10 });
  if (o.state === "refunded") return closed(410, "This purchase was refunded", "So this link no longer opens the Upgrade Pack.");
  if (o.state === "disputed") return closed(410, "This payment is disputed", "The bank behind it has asked for the money back, so this link is closed. If that is a mistake, email us.");
  if (o.state === "inactive") return page(env, 402, "This Team subscription is not active", `<p><a class="button" href="/buy/team?from=renew">Subscribe again</a></p>${help(env)}`, lock);
  if (o.state === "ended") return page(env, 410, "This Upgrade Pack has ended", `<p>It ran for 12 months, until ${longDate(o.exp)}.</p><p><a class="button" href="/buy/pack?from=renew">Buy another 12 months</a></p>${help(env)}`, lock);

  // HEAD is a program looking at the link. It is not counted, so it gets no key.
  const look = request.method === "HEAD", place = await seat(env, o.ref, look || (mine && h.signed));
  if (place === "closed") return closed(410, "This link was closed", "It does not open the Upgrade Pack any more.");
  if (place === "full") return closed(403, "This link has been opened too often", `One link opens the Upgrade Pack in ${BROWSERS} browsers, and this one has reached that.`);

  const here = `${url.origin}/claim?session_id=${id}`, unlock = { ref: o.ref, cookies: look ? [] : await unlockCookies(env, id, o) };
  // Buyers who do not know the name on their statement ask their bank for the money back.
  const seller = o.managed ? `<p class="quiet">Your receipt comes from Link, which is part of Stripe, and your card statement will say LINK.COM.</p>` : "";
  if (o.plan === "pack") return page(env, 200, "Your Upgrade Pack is open", `
<p>This browser is unlocked until <b>${longDate(o.exp)}</b>. Add your manifests and the plan and the rewritten files are ready.</p>
<p><a class="button" href="/#pack">Open the checker</a></p>
${keep(here, `It works for everyone at your company who is working on the upgrade, in up to ${BROWSERS} browsers. Do not post it anywhere public.`)}
${seller}`, unlock);

  if (!env.SHIPSHAPE_PRIVATE_KEY) return unavailable(env);
  const token = await teamToken(env, o.subscription, o.version);
  return page(env, 200, "You are on Shipshape Team", `
<p>Save this token as a repository or organisation secret named <code>SHIPSHAPE_TOKEN</code>. Treat it like a password.</p>
<div class="copy"><code id="token">${token}</code><button type="button" data-copy="token">Copy token</button></div>
<p>Then turn the Team features on in your workflow:</p>
<pre tabindex="0">permissions:
  contents: read
  pull-requests: write
steps:
  - uses: actions/checkout@v4
  - uses: 20041540MichaelKelly/shipshape@v1
    with:
      current: "1.34"
      target: "1.37"
      pr-comment: true
      team-token: \${{ secrets.SHIPSHAPE_TOKEN }}</pre>
<p>The Upgrade Pack is included. This browser is unlocked for the next month; open this link again to renew it.</p>
<p><a class="button" href="/#pack">Open the checker</a></p>
${keep(here, "It shows your token, so keep it private.")}
${seller}`, unlock);
}
function keep(link, note) {
  return `<h2>Keep this link</h2><p>Open it on any other computer to unlock that one too. ${note}</p>
<div class="copy"><code id="link">${link}</code><button type="button" data-copy="link">Copy link</button></div>
<p><a href="mailto:?subject=${encodeURIComponent("Shipshape: our unlock link")}&amp;body=${encodeURIComponent("Open this on any computer to unlock Shipshape there:\n\n" + link)}">Email it to yourself</a></p>`;
}

/* The Upgrade Pack */

// Sends the Upgrade Pack to a browser with a paid order, and to any other one a
// line that says why not. Without this the page has nothing to unlock.
async function packScript(env, headers, host) {
  const now = seconds(), h = await heldOrder(env, headers);
  if (!h) return script({ state: "locked" }, LOCKED);
  if (!setting(env, "STRIPE_API_KEY")) return script({ state: "unavailable" });
  const age = now - h.at, good = h.signed && h.exp > now && age > -300;
  let o = { ...h, state: "open" }, cookies = [];
  if (!good || age > CHECK_HOURS * 3600) {
    o = await tooMany(env, headers) ? { state: "unavailable" } : await orderOf(env, h.id);
    if (o.state === "open") cookies = await unlockCookies(env, h.id, o);
    else if (o.state === "unavailable" && good && age < GRACE_DAYS * DAY) o = { ...h, state: "open" };
    else if (o.state === "unavailable" || o.state === "pending") return script({ state: "unavailable" });
    else return script({ state: ["ended", "refunded", "disputed"].includes(o.state) ? o.state : "locked" }, LOCKED);
  }
  // A cookie that this Worker did not sign counts as a new browser.
  const place = await seat(env, h.ref, h.signed);
  if (place !== "open") return script({ state: place }, LOCKED);
  const code = await packCode(env);
  // A saved copy does not run on another site or after the order has ended.
  return code ? script({ state: "open", ref: h.ref, exp: o.exp }, cookies, `if (location.host === ${JSON.stringify(host)} && Date.now() < ${(o.exp + DAY) * 1000}) {\n${code}\n}\n`) : script({ state: "unavailable" });
}
async function packCode(env) {
  const r = env.PACK && await env.PACK.fetch("https://shipshape-pack/");
  if (r && r.ok) return r.text();
  console.log(JSON.stringify({ event: "error", path: "pack", message: "the Upgrade Pack did not answer" }));
  return "";
}
// The first line names the order, so a copy that turns up somewhere says whose it was.
function script(order, cookies = [], code = "") {
  const headers = new Headers({ "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex", "Strict-Transport-Security": "max-age=31536000" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response((code ? `// Shipshape Upgrade Pack. Order ${order.ref}, until ${longDate(order.exp)}. Do not share: https://shipshapek8s.com/pack/LICENSE.txt\n` : "") + "var SHIPSHAPE_ORDER = " + JSON.stringify(order) + ";\n" + code, { headers });
}

// Two cookies. The first proves the order to this Worker: its id, when Stripe
// last confirmed it and until when it runs, signed, and out of reach of scripts.
// The second is a note for the page, which only decides what the page shows. Both
// come from the server, because Safari clears what scripts store after a week
// without a visit.
const ORDER = "__Host-ss-order", FLAGS = "; Path=/; Secure; SameSite=Lax";
const LOCKED = [`${ORDER}=; Max-Age=0; HttpOnly${FLAGS}`, `ss-pack=; Max-Age=0${FLAGS}`];
async function unlockCookies(env, id, o) {
  const now = seconds(), body = [id, now, o.exp].join("."), age = `; Max-Age=${o.exp - now}`;
  const seal = b64(new Uint8Array(await crypto.subtle.sign("HMAC", await sealKey(env), bytes(body))));
  return [`${ORDER}=${body}.${seal}${age}; HttpOnly${FLAGS}`, `ss-pack=${encodeURIComponent(JSON.stringify({ exp: o.exp, ref: o.ref }))}${age}${FLAGS}`];
}
async function heldOrder(env, headers) {
  const m = /(?:^|;\s*)__Host-ss-order=(cs_(?:live|test)_[A-Za-z0-9]{10,250})\.(\d{1,12})\.(\d{1,12})\.([\w-]{43})(?:;|$)/.exec(headers.get("Cookie") || "");
  if (!m || !setting(env, "STRIPE_API_KEY")) return m ? { id: m[1], ref: reference(m[1]), signed: false } : null;
  const signed = await crypto.subtle.verify("HMAC", await sealKey(env), unb64(m[4]), bytes(m.slice(1, 4).join(".")));
  return { id: m[1], at: +m[2], exp: +m[3], ref: reference(m[1]), signed };
}
// Made from the Stripe key, so there is no second secret to look after. After a
// new Stripe key every browser is simply checked with Stripe again.
function sealKey(env) {
  return crypto.subtle.importKey("raw", bytes("shipshape-order:" + setting(env, "STRIPE_API_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
function reference(id) { return "SS-" + id.slice(-8).toUpperCase(); }

// Counts the browsers that one unlock link has opened, so that a link that gets
// out does not open the Upgrade Pack for everyone. UNLOCKS holds the number under
// the order's reference. The word closed in its place closes the link.
async function seat(env, ref, known) {
  if (!env.UNLOCKS) return "open";
  try {
    const value = (await env.UNLOCKS.get(ref) || "").trim(), n = Number(value) || 0;
    if (/^closed$/i.test(value)) return "closed";
    if (known) return "open";
    if (n >= BROWSERS) return "full";
    await env.UNLOCKS.put(ref, String(n + 1), { expirationTtl: 400 * DAY });
  } catch (e) {
    // Someone who paid is not shut out because of a counter.
    console.log(JSON.stringify({ event: "error", path: "seat", message: String(e && e.message) }));
  }
  return "open";
}

/* Orders */

// What an order is worth right now.
async function orderOf(env, id) {
  const { status, body: s } = await purchase(env, id), now = seconds(), ref = reference(id);
  if (status === 404 || (s.livemode === false && !env.TEST_CHECKOUT)) return { state: "unknown" };
  if (status !== 200) return { state: "unavailable" };
  const plan = planOf(env, s);
  if (!plan) return { state: "other" };
  if (s.status !== "complete" || !["paid", "no_payment_required"].includes(s.payment_status)) return { state: "pending" };
  // A refund does not change the Checkout Session, only the charge behind it.
  const charge = (s.payment_intent || {}).latest_charge || {}, managed = !!(s.managed_payments || {}).enabled;
  if (charge.refunded) return { state: "refunded" };
  if (charge.disputed) return { state: "disputed" };
  if (plan === "pack") {
    const exp = s.created + PACK_DAYS * DAY;
    return { state: exp > now ? "open" : "ended", plan, ref, exp, managed };
  }
  // Team: the subscription has to be live now, not only when it was bought.
  const sub = await subscription(env, s.subscription);
  if (!sub) return { state: "unavailable" };
  return { state: sub.active ? "open" : "inactive", plan, ref, exp: now + TEAM_BROWSER_DAYS * DAY, managed, subscription: s.subscription, version: sub.version };
}
// Reads a purchase, with the payment behind it to see whether it was refunded.
// A key that may not read all of that still has to open what people paid for,
// so then this asks for less.
async function purchase(env, id) {
  let r;
  for (const more of ["?expand[]=payment_link&expand[]=payment_intent.latest_charge", "?expand[]=payment_link", ""]) {
    r = await stripe(env, `checkout/sessions/${id}${more}`);
    if (r.status !== 400 && r.status !== 403) break;
  }
  return r;
}
// The Stripe account may sell other things, so a purchase has to say that it is
// for Shipshape. The Payment Link's metadata does that, and keeps earlier
// purchases working when the link is replaced, for example to change the price.
// A link without metadata counts while it is the one in the settings.
function planOf(env, s) {
  const named = (s.metadata || {}).shipshape_plan, link = s.payment_link && s.payment_link.url;
  return ["pack", "team"].find(p => named ? named === p : checkout(env, p) && sameLink(checkout(env, p), link));
}
function sameLink(a, b) {
  try { const x = new URL(a), y = new URL(b); return x.host === y.host && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, ""); } catch { return false; }
}

/* Team licences. A token is the subscription id signed with our key, so there
   is no list of tokens to keep. To cancel a leaked one, add the metadata
   shipshape_token_version = 2 to the subscription in Stripe and have the
   customer open their claim link again. */

async function licence(request, env) {
  if (request.method !== "POST") return new Response("method not allowed\n", { status: 405, headers: { Allow: "POST" } });
  if (!env.SHIPSHAPE_PRIVATE_KEY || !setting(env, "STRIPE_API_KEY")) return text(503, "licences are not available");
  const token = /^Bearer\s+(\S+)$/.exec(request.headers.get("Authorization") || "");
  if (!token) return text(401, "missing bearer token");
  const claim = await readTeamToken(env, token[1]);
  if (!claim) return text(401, "unknown token");
  if (await tooMany(env, request.headers)) return text(429, "too many requests, try again in a minute");
  const sub = await subscription(env, claim.s);
  if (!sub) return text(503, "could not check the subscription, try again");
  if (sub.version !== claim.v) return text(401, "this token has been replaced");
  if (!sub.active) return text(402, "subscription is not active");
  const exp = Math.floor(Date.now() / 1000) + LICENCE_HOURS * 3600;
  const { key } = await keys(env), payload = bytes(JSON.stringify({ sub: sub.customer, plan: "team", exp }));
  const signed = b64(payload) + "." + b64(new Uint8Array(await crypto.subtle.sign("Ed25519", key, payload)));
  return new Response(JSON.stringify({ license: signed, expires_at: new Date(exp * 1000).toISOString() }) + "\n", { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function subscription(env, id) {
  if (!/^sub_[A-Za-z0-9]+$/.test(id || "")) return null;
  const { status, body } = await stripe(env, "subscriptions/" + id);
  if (status === 404) return { active: false, version: 0 };
  if (status !== 200) return null;
  // past_due stays active: Stripe is still retrying the card.
  return { active: ["active", "trialing", "past_due"].includes(body.status), customer: String(body.customer), version: Number((body.metadata || {}).shipshape_token_version || 1) };
}
const TOKEN = "shipshape-team-token:"; // keeps token and licence signatures apart
async function teamToken(env, sub, version) {
  const { key } = await keys(env), payload = b64(bytes(JSON.stringify({ s: sub, v: version })));
  return "shp_" + payload + "." + b64(new Uint8Array(await crypto.subtle.sign("Ed25519", key, bytes(TOKEN + payload))));
}
async function readTeamToken(env, token) {
  const m = /^shp_([\w-]+)\.([\w-]+)$/.exec(token);
  if (!m || token.length > 1000) return null;
  try {
    const { pub } = await keys(env);
    return await crypto.subtle.verify("Ed25519", pub, unb64(m[2]), bytes(TOKEN + m[1])) ? JSON.parse(new TextDecoder().decode(unb64(m[1]))) : null;
  } catch { return null; }
}
// The private key is the 32-byte seed that `shipshape-server keygen` prints.
async function keys(env) {
  const seed = unb64(env.SHIPSHAPE_PRIVATE_KEY.trim());
  if (seed.length !== 32) throw new Error("SHIPSHAPE_PRIVATE_KEY is not a 32-byte key");
  const der = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20, ...seed]);
  const key = await crypto.subtle.importKey("pkcs8", der, "Ed25519", true, ["sign"]);
  const { x } = await crypto.subtle.exportKey("jwk", key);
  return { key, pub: await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x }, "Ed25519", false, ["verify"]) };
}

/* Small things */

async function stripe(env, path) {
  const r = await fetch("https://api.stripe.com/v1/" + path, { headers: { Authorization: "Bearer " + setting(env, "STRIPE_API_KEY") } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 404) console.log(JSON.stringify({ event: "stripe", status: r.status, code: body.error && (body.error.code || body.error.type) }));
  return { status: r.status, body };
}
function seconds() { return Math.floor(Date.now() / 1000); }
function bytes(s) { return new TextEncoder().encode(s); }
function b64(u8) { return btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function unb64(s) { return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)); }
function longDate(seconds) { return new Date(seconds * 1000).toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function text(status, message) { return new Response(message + "\n", { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } }); }
function support(env) {
  const to = esc(env.SUPPORT_EMAIL || "support@shipshapek8s.com");
  return `<a href="mailto:${to}">${to}</a>`;
}
function help(env) { return `<p class="quiet">Stuck? Email ${support(env)}. If you have paid, include the receipt.</p>`; }
function unavailable(env) { return page(env, 503, "We cannot check your purchase right now", `<p>Your payment is safe with Stripe. Open this link again in a few minutes.</p>${help(env)}`); }

// Every page here has the same look as the site and the same strict policy.
function page(env, status, title, body, { ref, cookies = [], refresh } = {}) {
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, no-transform", "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Strict-Transport-Security": "max-age=31536000"
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">${refresh ? `\n<meta http-equiv="refresh" content="${refresh}">` : ""}
<title>${esc(title)} - Shipshape</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site.css">
<script src="/claim.js" defer></script>
</head>
<body class="plain"${ref ? ` data-ref="${esc(ref)}"` : ""}>
<header class="bar"><a class="brand" href="/"><img src="/icon.svg" alt="" width="28" height="28">Shipshape</a></header>
<main class="text">
<h1>${esc(title)}</h1>
${body}
</main>
</body>
</html>
`, { status, headers });
}
