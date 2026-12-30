// Tests the Worker with a stand-in for Stripe: node test/worker.mjs
// With --serve it listens on port 8787 instead, so the real CLI can be pointed
// at it (SHIPSHAPE_SERVER=http://127.0.0.1:8787).
import assert from "node:assert";
import { createServer } from "node:http";
import { generateKeyPairSync, createPublicKey, verify } from "node:crypto";
import worker, * as exported from "../worker/index.mjs";

const PACK_DAYS = 365;
// Cloudflare refuses to start a Worker whose module exports anything else.
assert.deepStrictEqual(Object.keys(exported), ["default"]);

const { privateKey } = generateKeyPairSync("ed25519");
const seed = process.env.SEED || privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("base64");
// Stand-ins for the Worker that has the Upgrade Pack, and for the link counts.
let served = 0; const PACK = { fetch: async () => { served++; return new Response("var ShipshapePack = 'the thing that is sold';\n"); } };
const store = () => { const m = new Map(); return { m, get: async k => m.has(k) ? m.get(k) : null, put: async (k, v, o) => { assert(o.expirationTtl > 366 * 86400); m.set(k, v); } }; };
const env = {
  PACK, PACK_CHECKOUT_URL: "https://buy.stripe.com/packlink", TEAM_CHECKOUT_URL: "https://buy.stripe.com/teamlink",
  STRIPE_API_KEY: "rk_live_x", SHIPSHAPE_PRIVATE_KEY: seed, SUPPORT_EMAIL: "help@example.com"
};
const now = Math.floor(Date.now() / 1000), id = n => "cs_live_" + n.padStart(24, "0");
const session = (o = {}) => ({ status: "complete", payment_status: "paid", created: now - 60, payment_link: { url: "https://buy.stripe.com/packlink" }, customer_details: { email: "buyer@example.com" }, ...o });
const sessions = {
  [id("pack")]: session(),
  [id("free")]: session({ payment_status: "no_payment_required" }),
  [id("slow")]: session({ payment_status: "unpaid" }),
  [id("open")]: session({ status: "open", payment_status: "unpaid" }),
  [id("other")]: session({ payment_link: { url: "https://buy.stripe.com/something-else" } }),
  [id("nolink")]: session({ payment_link: null }),
  [id("oldprice")]: session({ payment_link: { url: "https://buy.stripe.com/last-years-link" }, metadata: { shipshape_plan: "pack" } }),
  [id("elsewhere")]: session({ metadata: { shipshape_plan: "something else" } }),
  [id("old")]: session({ created: now - (PACK_DAYS + 1) * 86400 }),
  [id("back")]: session({ metadata: { shipshape_plan: "pack" }, payment_intent: { latest_charge: { amount: 12177, amount_refunded: 12177, refunded: true } } }),
  [id("bank")]: session({ metadata: { shipshape_plan: "pack" }, payment_intent: { latest_charge: { amount: 12177, amount_refunded: 0, refunded: false, disputed: true } } }),
  [id("part")]: session({ metadata: { shipshape_plan: "pack" }, payment_intent: { latest_charge: { amount: 12177, amount_refunded: 2000, refunded: false } } }),
  [id("team")]: session({ payment_link: { url: "https://buy.stripe.com/teamlink" }, subscription: "sub_live1" }),
  [id("ended")]: session({ payment_link: { url: "https://buy.stripe.com/teamlink" }, subscription: "sub_ended" })
};
const subs = { sub_live1: { status: "active", customer: "cus_1", metadata: {} }, sub_ended: { status: "canceled", customer: "cus_2", metadata: {} } };
let down = false, denied = /^$/; const calls = [];
globalThis.fetch = async (url, init) => {
  const u = new URL(url); calls.push(u.pathname + u.search);
  assert.strictEqual(u.origin, "https://api.stripe.com"); assert.match(init.headers.Authorization, /^Bearer rk_(live|test)_[xy]$/);
  if (down) return new Response("{}", { status: 500 });
  if (denied.test(u.search) && u.search) return Response.json({ error: { type: "invalid_request_error" } }, { status: 403 });
  const [, kind, key] = /^\/v1\/(checkout\/sessions|subscriptions)\/(.+)$/.exec(u.pathname), hit = (kind === "subscriptions" ? subs : sessions)[key];
  return hit ? Response.json(hit) : Response.json({ error: { code: "resource_missing" } }, { status: 404 });
};
const log = console.log; let logs = [];
const go = async (path, init, e = env) => { console.log = l => logs.push(String(l)); try { return await worker.fetch(new Request("https://shipshapek8s.com" + path, init), e); } finally { console.log = log; } };

if (process.argv.includes("--serve")) {
  createServer(async (req, res) => {
    const r = await worker.fetch(new Request("http://127.0.0.1:8787" + req.url, { method: req.method, headers: req.headers }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
  }).listen(8787, "127.0.0.1", () => log("listening on http://127.0.0.1:8787"));
} else {
  // Buying
  let r = await go("/buy/pack?from=plan-top");
  assert.deepStrictEqual([r.status, r.headers.get("Location")], [302, "https://buy.stripe.com/packlink?client_reference_id=plan-top"]);
  assert.deepStrictEqual(JSON.parse(logs.pop()), { event: "buy", plan: "pack", from: "plan-top", open: true });
  assert.strictEqual((await go("/buy/pack")).headers.get("Location"), "https://buy.stripe.com/packlink");
  r = await go("/buy/pack?from=%22%3E%3Cscript%3E"); assert.strictEqual(r.headers.get("Location"), "https://buy.stripe.com/packlink?client_reference_id=script");
  r = await go("/buy/pack", {}, { SUPPORT_EMAIL: "help@example.com" }); assert.strictEqual(r.status, 503); assert((await r.text()).includes("mailto:help@example.com"));
  r = await go("/buy/pack", {}, { ...env, PACK_CHECKOUT_URL: "javascript:alert(1)" }); assert.strictEqual(r.status, 503);
  r = await go("/buy/pack", {}, { ...env, STRIPE_API_KEY: "" }); assert.strictEqual(r.status, 503, "no checkout without a way to unlock");
  for (const empty of [undefined, { fetch: async () => new Response("not deployed yet", { status: 503 }) }]) assert.strictEqual((await go("/buy/pack", {}, { ...env, PACK: empty })).status, 503, "no checkout without something to deliver");
  r = await go("/buy/team", {}, { ...env, SHIPSHAPE_PRIVATE_KEY: "" }); assert.strictEqual(r.status, 503);
  assert.strictEqual((await go("/buy/pack", { method: "POST" })).status, 405);

  // Stripe's practice account takes made-up cards, so by mistake or not it never opens the real thing.
  const testLink = "https://buy.stripe.com/test_packlink", practice = { ...env, STRIPE_API_KEY: "rk_test_x", PACK_CHECKOUT_URL: testLink };
  for (const e of [practice, { ...env, STRIPE_API_KEY: "rk_test_x" }, { ...env, PACK_CHECKOUT_URL: testLink }]) assert.strictEqual((await go("/buy/pack", {}, e)).status, 503, "practice settings keep checkout closed");
  assert.strictEqual((await go("/claim?session_id=" + id("pack"), {}, practice)).status, 503);
  sessions[id("madeup")] = session({ livemode: false }); r = await go("/claim?session_id=" + id("madeup")); assert.deepStrictEqual([r.status, r.headers.get("Set-Cookie")], [404, null]);
  assert.strictEqual((await go("/buy/pack", {}, { ...practice, TEST_CHECKOUT: "yes" })).headers.get("Location"), testLink, "a test site can still use it");
  assert.strictEqual((await go("/claim?session_id=" + id("madeup"), {}, { ...env, STRIPE_API_KEY: "rk_test_x", TEST_CHECKOUT: "yes" })).status, 200);
  // Neither does a key that could move money, should someone paste the wrong one.
  const full = { ...env, STRIPE_API_KEY: "sk_live_x" }, sofar = calls.length;
  assert.strictEqual((await go("/buy/pack", {}, full)).status, 503, "a full secret key keeps checkout closed");
  assert.strictEqual((await go("/claim?session_id=" + id("pack"), {}, full)).status, 503);
  assert.strictEqual(calls.length, sofar, "and it is never sent anywhere");

  // One visitor cannot use up Stripe's request limit for everybody.
  const seen = {}, LOOKUPS = { limit: async ({ key }) => ({ success: (seen[key] = (seen[key] || 0) + 1) <= 3 }) }, from = ip => ({ headers: { "CF-Connecting-IP": ip } });
  const knock = async ip => (await go("/claim?session_id=" + id("missing"), from(ip), { ...env, LOOKUPS })).status, asked = calls.length;
  assert.deepStrictEqual([await knock("192.0.2.1"), await knock("192.0.2.1"), await knock("192.0.2.1"), await knock("192.0.2.1"), await knock("192.0.2.2")], [404, 404, 404, 429, 404]);
  assert.strictEqual(calls.length - asked, 4, "the refused one never reached Stripe");
  for (let i = 1; i <= 4; i++) r = await go("/claim?session_id=" + id("pack"), from("2001:db8:1:2::" + i), { ...env, LOOKUPS });
  assert.deepStrictEqual([r.status, r.headers.get("Set-Cookie")], [429, null], "one IPv6 line counts as one visitor");

  // Claiming
  const set = res => res.headers.getSetCookie(), refOf = n => "SS-" + id(n).slice(-8).toUpperCase();
  const FLAGS = "; Path=/; Secure; SameSite=Lax", GONE = ["__Host-ss-order=; Max-Age=0; HttpOnly" + FLAGS, "ss-pack=; Max-Age=0" + FLAGS];
  // What a browser keeps after an answer, and the note the page reads. Any other cookie, or a missing flag, fails here.
  const unlock = async res => {
    const [order, note, ...more] = set(res); if (!order) return null;
    const a = /^(__Host-ss-order=cs_\w+\.\d+\.\d+\.[\w-]{43}); Max-Age=(\d+); HttpOnly; Path=\/; Secure; SameSite=Lax$/.exec(order), b = /^(ss-pack=([^;]+)); Max-Age=(\d+); Path=\/; Secure; SameSite=Lax$/.exec(note);
    assert(a && b && !more.length && a[2] === b[3], order + " " + note); return { ...JSON.parse(decodeURIComponent(b[2])), age: +a[2], order: a[1], jar: a[1] + "; " + b[1] };
  };
  r = await go("/claim?session_id=" + id("pack"));
  assert.strictEqual(r.status, 200); assert.strictEqual(r.headers.get("Cache-Control"), "no-store, no-transform"); assert.strictEqual(r.headers.get("Referrer-Policy"), "no-referrer");
  assert(r.headers.get("Content-Security-Policy").includes("script-src 'self'"));
  const html = await r.clone().text(); assert(!html.includes("buyer@example.com"), "the page shows no customer details");
  const bought = await unlock(r); assert.deepStrictEqual([bought.exp, bought.ref], [sessions[id("pack")].created + PACK_DAYS * 86400, refOf("pack")]);
  assert(html.includes(`data-ref="${refOf("pack")}"`)); assert(Math.abs(bought.age - (PACK_DAYS * 86400 - 60)) < 5, "the cookies last as long as the purchase");
  assert.strictEqual(decodeURIComponent(/body=([^"]+)"/.exec(html)[1]).split("\n").pop(), "https://shipshapek8s.com/claim?session_id=" + id("pack"));
  assert(await unlock(await go("/claim?session_id=" + id("free"))));
  assert(await unlock(await go("/claim?session_id=" + id("oldprice"))), "earlier purchases survive a new Payment Link");
  assert(!html.includes("LINK.COM")); sessions[id("free")].managed_payments = { enabled: true };
  assert((await (await go("/claim?session_id=" + id("free"))).text()).includes("your card statement will say LINK.COM"), "the buyer learns which name to look for");
  for (const [name, status] of [["elsewhere", 404], ["slow", 202], ["open", 202], ["other", 404], ["nolink", 404], ["old", 410], ["back", 410], ["bank", 410], ["ended", 402], ["missing", 404]]) {
    r = await go("/claim?session_id=" + id(name)); assert.strictEqual(r.status, status, name); assert.strictEqual(await unlock(r), null, name + " must not unlock");
  }
  // Refunds. The browser that was unlocked by this purchase is locked again, any other one is left alone.
  assert(await unlock(await go("/claim?session_id=" + id("part"))), "a partial refund keeps the purchase");
  const with_ = (name, jar) => go("/claim?session_id=" + id(name), { headers: { Cookie: jar } }), charge = sessions[id("back")].payment_intent.latest_charge;
  charge.refunded = false; const later = await unlock(await go("/claim?session_id=" + id("back"))); charge.refunded = true;
  assert.deepStrictEqual(set(await with_("back", later.jar)), GONE); assert.deepStrictEqual(set(await with_("back", bought.jar)), []);

  // The Upgrade Pack itself. Its code leaves the server for a paid order and for nothing else.
  const PAID = /the thing that is sold/, load = async (jar, e = env, init = {}) => { const res = await go("/pack/pack.js", { ...init, headers: { ...init.headers, ...(jar ? { Cookie: jar } : {}) } }, e), body = await res.clone().text(); return { res, body, paid: PAID.test(body), order: res.status === 200 && body ? JSON.parse(/^var SHIPSHAPE_ORDER = (.*);$/m.exec(body)[1]) : null }; };
  let x = await load(bought.jar), asked2 = calls.length; assert(x.paid); assert.deepStrictEqual(x.order, { state: "open", ref: refOf("pack"), exp: bought.exp });
  assert(x.body.startsWith("// Shipshape Upgrade Pack. Order " + refOf("pack") + ", until "), "a copy says whose it is");
  // A copy runs here, until the order ends, and nowhere else.
  const run = (host, when) => new Function("location", "Date", x.body + "; return typeof ShipshapePack;")({ host }, { now: () => when });
  assert.deepStrictEqual([run("shipshapek8s.com", now * 1000), run("copy.example", now * 1000), run("", now * 1000), run("shipshapek8s.com", (bought.exp + 2 * 86400) * 1000)], ["string", "undefined", "undefined", "undefined"]);
  for (const [k, v] of [["Cache-Control", "private, no-store"], ["Cross-Origin-Resource-Policy", "same-origin"], ["X-Content-Type-Options", "nosniff"], ["Content-Type", "text/javascript; charset=utf-8"]]) assert.strictEqual(x.res.headers.get(k), v);
  await load(bought.jar); assert.strictEqual(calls.length, asked2, "Stripe is not asked on every visit"); assert.deepStrictEqual(set(x.res), []);
  // Break-in attempts: no cookie, only the note, a made-up order, and every way to change a real cookie.
  const [cid, at, exp, seal] = /order=([^;]+)/.exec(bought.order)[1].split("."), jar = (...p) => "__Host-ss-order=" + p.join("."), years = String(+exp + 5 * 365 * 86400), before2 = served;
  for (const j of ["", "ss-pack=" + encodeURIComponent(JSON.stringify({ exp: 4e9, ref: "SS-HACKED00" })), "__Host-ss-order=", "__Host-ss-order=true", jar(id("nobody"), at, exp, seal), jar(id("nobody"), at, exp, "A".repeat(43)), jar(id("other"), at, exp, seal), jar(id("old"), at, years, seal), jar(id("slow"), at, exp, seal),
    jar(cid + "/../x", at, exp, seal), jar("cs_live_" + "a".repeat(300), at, exp, seal), jar(cid, at, exp), jar(cid, at, exp, seal + "x")]) { x = await load(j); assert(!x.paid && x.order.state !== "open", j); if (x.order.state !== "unavailable") assert.deepStrictEqual(set(x.res), GONE, j); }
  assert.strictEqual(served, before2, "the Worker that has it was not even asked");
  assert.strictEqual((await load(later.jar.replace(/\.\d+\.(\d+)\./, ".1.$1."))).order.state, "refunded"); assert.strictEqual((await load(bought.jar, env, { method: "POST" })).res.status, 405);
  // Changing the dates of a real order gains nothing: Stripe is asked, and the real dates come back.
  x = await load(jar(cid, at, years, seal)); assert(x.paid); assert.strictEqual((await unlock(x.res)).exp, bought.exp);
  // Stripe is asked again after a day. When it does not answer, a buyer keeps working for two weeks.
  const real = Date.now, shift = days => { Date.now = () => real() + days * 864e5; };
  shift(2); x = await load(bought.jar); assert(x.paid && calls.length > asked2); const renewed = await unlock(x.res); assert(renewed.exp === bought.exp && renewed.order !== bought.order);
  down = true; x = await load(bought.jar); assert(x.paid && !set(x.res).length); shift(15); x = await load(bought.jar); assert(!x.paid && x.order.state === "unavailable" && !set(x.res).length, "after that it waits for Stripe"); down = false; assert((await load(bought.jar)).paid);
  shift(366); x = await load(bought.jar); assert(!x.paid && x.order.state === "ended"); Date.now = real;
  // A refund closes browsers that are already open, within a day.
  sessions[id("pack")].payment_intent = { latest_charge: { refunded: true } }; shift(1.1); x = await load(bought.jar); assert(!x.paid && x.order.state === "refunded"); assert.deepStrictEqual(set(x.res), GONE); Date.now = real; delete sessions[id("pack")].payment_intent;
  // A new Stripe key does not lock buyers out, and an old signature is worth nothing by itself.
  const rotated = { ...env, STRIPE_API_KEY: "rk_live_y" }; x = await load(bought.jar, rotated); assert(x.paid && (await unlock(x.res)).order !== bought.order);
  x = await load(bought.jar, { ...env, STRIPE_API_KEY: "" }); assert(!x.paid && x.order.state === "unavailable" && !set(x.res).length);
  for (const broken of [undefined, { fetch: async () => new Response("", { status: 500 }) }]) { x = await load(bought.jar, { ...env, PACK: broken }); assert(!x.paid && x.order.state === "unavailable"); }

  // One link opens 50 browsers. A browser that comes back is not counted again, and a program that only looks gets no key.
  const shop = { ...env, UNLOCKS: store() }, open_ = async (jar, init = {}) => go("/claim?session_id=" + id("pack"), { ...init, headers: jar ? { Cookie: jar } : {} }, shop); let first;
  r = await open_("", { method: "HEAD" }); assert.deepStrictEqual([r.status, set(r).length, shop.UNLOCKS.m.size], [200, 0, 0]);
  for (let i = 1; i <= 50; i++) { r = await open_(); assert.strictEqual(r.status, 200, "browser " + i); first = first || await unlock(r); }
  assert.strictEqual(shop.UNLOCKS.m.get(refOf("pack")), "50"); r = await open_(); assert.strictEqual(r.status, 403); assert.deepStrictEqual(set(r), []);
  assert.strictEqual((await open_(first.jar)).status, 200); assert((await load(first.jar, shop)).paid); assert.strictEqual(shop.UNLOCKS.m.get(refOf("pack")), "50");
  x = await load(jar(cid, at, exp, "A".repeat(43)), shop); assert(!x.paid && x.order.state === "full", "the count cannot be skipped by writing the cookie by hand");
  shop.UNLOCKS.m.set(refOf("pack"), " Closed "); x = await load(first.jar, shop); assert(!x.paid && x.order.state === "closed"); assert.deepStrictEqual(set(x.res), GONE); assert.strictEqual((await open_(first.jar)).status, 410);
  assert(![...shop.UNLOCKS.m.keys()].some(k => /cs_/.test(k)), "the storage holds no unlock links");
  shop.UNLOCKS = { get: async () => { throw new Error("storage is down"); } }; assert.strictEqual((await open_()).status, 200, "a broken counter does not lock buyers out");

  // A key without permission for the extra details still opens purchases.
  denied = /payment_intent/; assert(await unlock(await go("/claim?session_id=" + id("pack"))));
  denied = /expand/; assert(await unlock(await go("/claim?session_id=" + id("oldprice")))); denied = /^$/;

  const before = calls.length;
  for (const bad of ["", "?session_id=", "?session_id=cs_live_short", "?session_id=../subscriptions/sub_live1", "?session_id=" + id("pack") + "%2F..%2Fx", "?session_id=%3Cscript%3E"]) assert.strictEqual((await go("/claim" + bad)).status, 400, bad);
  assert.strictEqual(calls.length, before, "a malformed id never reaches Stripe");
  down = true; r = await go("/claim?session_id=" + id("pack")); assert.strictEqual(r.status, 503); assert.strictEqual(await unlock(r), null); down = false;
  assert.strictEqual((await go("/claim?session_id=" + id("pack"), {}, { PACK_CHECKOUT_URL: env.PACK_CHECKOUT_URL })).status, 503);

  // Team
  r = await go("/claim?session_id=" + id("team")); const page = await r.text(), token = /id="token">([^<]+)</.exec(page)[1];
  assert(/^shp_[\w-]+\.[\w-]+$/.test(token) && page.includes("${{ secrets.SHIPSHAPE_TOKEN }}"));
  const lic = (t, e) => go("/v1/license", { method: "POST", headers: t ? { Authorization: "Bearer " + t } : {} }, e);
  r = await lic(token); assert.strictEqual(r.status, 200);
  const { license, expires_at } = await r.json(), [payload, sig] = license.split(".");
  const pub = createPublicKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed, "base64")]), format: "der", type: "pkcs8" });
  assert(verify(null, Buffer.from(payload, "base64url"), pub, Buffer.from(sig, "base64url")), "the licence signature is valid");
  const claims = JSON.parse(Buffer.from(payload, "base64url")); assert.deepStrictEqual([claims.sub, claims.plan], ["cus_1", "team"]);
  assert(Math.abs(claims.exp - now - 86400) < 5 && expires_at.endsWith("Z"));
  assert.strictEqual((await lic(null)).status, 401);
  const n = calls.length, flip = token.replace(/\.(.)/, (m, c) => "." + (c === "A" ? "B" : "A"));
  for (const forged of ["shp_abc.def", flip, "shp_" + license, token.replace("shp_", "shq_")]) assert.strictEqual((await lic(forged)).status, 401, forged);
  assert.strictEqual(calls.length, n, "a forged token never reaches Stripe");
  subs.sub_live1.status = "past_due"; assert.strictEqual((await lic(token)).status, 200);
  subs.sub_live1.status = "canceled"; assert.strictEqual((await lic(token)).status, 402);
  subs.sub_live1.status = "active"; subs.sub_live1.metadata = { shipshape_token_version: "2" }; assert.strictEqual((await lic(token)).status, 401, "a replaced token stops working");
  subs.sub_live1.metadata = {}; down = true; assert.strictEqual((await lic(token)).status, 503); down = false;
  assert.strictEqual((await lic(token, { ...env, SHIPSHAPE_PRIVATE_KEY: "" })).status, 503);
  assert.strictEqual((await go("/v1/license")).status, 405);

  assert.strictEqual((await go("/nope")).status, 404);
  assert(!logs.join("\n").match(/buyer@|cs_(live|test)|rk_(live|test)|shp_/), "logs hold no customer details or secrets");
  console.log("worker: all checks passed");
}
