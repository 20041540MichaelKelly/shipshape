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
const env = {
  PACK_CHECKOUT_URL: "https://buy.stripe.com/packlink", TEAM_CHECKOUT_URL: "https://buy.stripe.com/teamlink",
  STRIPE_API_KEY: "rk_live_x", SHIPSHAPE_PRIVATE_KEY: seed, SUPPORT_EMAIL: "help@example.com"
};
const now = Math.floor(Date.now() / 1000), id = n => "cs_live_" + n.padEnd(24, "0");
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
  [id("part")]: session({ metadata: { shipshape_plan: "pack" }, payment_intent: { latest_charge: { amount: 12177, amount_refunded: 2000, refunded: false } } }),
  [id("team")]: session({ payment_link: { url: "https://buy.stripe.com/teamlink" }, subscription: "sub_live1" }),
  [id("ended")]: session({ payment_link: { url: "https://buy.stripe.com/teamlink" }, subscription: "sub_ended" })
};
const subs = { sub_live1: { status: "active", customer: "cus_1", metadata: {} }, sub_ended: { status: "canceled", customer: "cus_2", metadata: {} } };
let down = false, denied = /^$/; const calls = [];
globalThis.fetch = async (url, init) => {
  const u = new URL(url); calls.push(u.pathname + u.search);
  assert.strictEqual(u.origin, "https://api.stripe.com"); assert.match(init.headers.Authorization, /^Bearer rk_(live|test)_x$/);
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
  r = await go("/buy/team", {}, { ...env, SHIPSHAPE_PRIVATE_KEY: "" }); assert.strictEqual(r.status, 503);
  assert.strictEqual((await go("/buy/pack", { method: "POST" })).status, 405);

  // Stripe's practice account takes made-up cards, so by mistake or not it never opens the real thing.
  const testLink = "https://buy.stripe.com/test_packlink", practice = { ...env, STRIPE_API_KEY: "rk_test_x", PACK_CHECKOUT_URL: testLink };
  for (const e of [practice, { ...env, STRIPE_API_KEY: "rk_test_x" }, { ...env, PACK_CHECKOUT_URL: testLink }]) assert.strictEqual((await go("/buy/pack", {}, e)).status, 503, "practice settings keep checkout closed");
  assert.strictEqual((await go("/claim?session_id=" + id("pack"), {}, practice)).status, 503);
  sessions[id("madeup")] = session({ livemode: false }); r = await go("/claim?session_id=" + id("madeup")); assert.deepStrictEqual([r.status, r.headers.get("Set-Cookie")], [404, null]);
  assert.strictEqual((await go("/buy/pack", {}, { ...practice, TEST_CHECKOUT: "yes" })).headers.get("Location"), testLink, "a test site can still use it");
  assert.strictEqual((await go("/claim?session_id=" + id("madeup"), {}, { ...env, STRIPE_API_KEY: "rk_test_x", TEST_CHECKOUT: "yes" })).status, 200);

  // One visitor cannot use up Stripe's request limit for everybody.
  const seen = {}, LOOKUPS = { limit: async ({ key }) => ({ success: (seen[key] = (seen[key] || 0) + 1) <= 3 }) }, from = ip => ({ headers: { "CF-Connecting-IP": ip } });
  const knock = async ip => (await go("/claim?session_id=" + id("missing"), from(ip), { ...env, LOOKUPS })).status, asked = calls.length;
  assert.deepStrictEqual([await knock("192.0.2.1"), await knock("192.0.2.1"), await knock("192.0.2.1"), await knock("192.0.2.1"), await knock("192.0.2.2")], [404, 404, 404, 429, 404]);
  assert.strictEqual(calls.length - asked, 4, "the refused one never reached Stripe");
  for (let i = 1; i <= 4; i++) r = await go("/claim?session_id=" + id("pack"), from("2001:db8:1:2::" + i), { ...env, LOOKUPS });
  assert.deepStrictEqual([r.status, r.headers.get("Set-Cookie")], [429, null], "one IPv6 line counts as one visitor");

  // Claiming
  const cookie = res => res.headers.get("Set-Cookie") || "";
  const unlock = async res => { const m = /^ss-pack=([^;]+); Max-Age=(\d+); Path=\/; Secure; SameSite=Lax$/.exec(cookie(res)); return m && JSON.parse(decodeURIComponent(m[1])); };
  r = await go("/claim?session_id=" + id("pack"));
  assert.strictEqual(r.status, 200); assert.strictEqual(r.headers.get("Cache-Control"), "no-store, no-transform"); assert.strictEqual(r.headers.get("Referrer-Policy"), "no-referrer");
  assert(r.headers.get("Content-Security-Policy").includes("script-src 'self'"));
  const html = await r.clone().text(); assert(!html.includes("buyer@example.com"), "the page shows no customer details");
  assert.deepStrictEqual(await unlock(r), { plan: "pack", exp: sessions[id("pack")].created + PACK_DAYS * 86400, ref: "SS-" + id("pack").slice(-8).toUpperCase() });
  assert(html.includes(`data-ref="SS-${id("pack").slice(-8).toUpperCase()}"`)); assert(Math.abs(+/Max-Age=(\d+)/.exec(cookie(r))[1] - (PACK_DAYS * 86400 - 60)) < 5, "the cookie lasts as long as the purchase");
  assert.strictEqual(decodeURIComponent(/body=([^"]+)"/.exec(html)[1]).split("\n").pop(), "https://shipshapek8s.com/claim?session_id=" + id("pack"));
  assert.strictEqual((await unlock(await go("/claim?session_id=" + id("free")))).plan, "pack");
  assert.strictEqual((await unlock(await go("/claim?session_id=" + id("oldprice")))).plan, "pack", "earlier purchases survive a new Payment Link");
  assert(!html.includes("LINK.COM")); sessions[id("free")].managed_payments = { enabled: true };
  assert((await (await go("/claim?session_id=" + id("free"))).text()).includes("your card statement will say LINK.COM"), "the buyer learns which name to look for");
  for (const [name, status] of [["elsewhere", 404], ["slow", 202], ["open", 202], ["other", 404], ["nolink", 404], ["old", 410], ["back", 410], ["ended", 402], ["missing", 404]]) {
    r = await go("/claim?session_id=" + id(name)); assert.strictEqual(r.status, status, name); assert.strictEqual(await unlock(r), null, name + " must not unlock");
  }
  // Refunds. The browser that was unlocked by this purchase is locked again, any other one is left alone.
  assert.strictEqual((await unlock(await go("/claim?session_id=" + id("part")))).plan, "pack", "a partial refund keeps the purchase");
  const back = "SS-" + id("back").slice(-8).toUpperCase(), with_ = c => go("/claim?session_id=" + id("back"), { headers: { Cookie: c } });
  assert.strictEqual(cookie(await with_("ss-pack=" + encodeURIComponent(JSON.stringify({ plan: "pack", exp: 1, ref: back })))), "ss-pack=; Max-Age=0; Path=/; Secure; SameSite=Lax");
  assert.strictEqual(cookie(await with_("ss-pack=" + encodeURIComponent(JSON.stringify({ plan: "pack", exp: 1, ref: "SS-ANOTHER1" })))), "");

  // A key without permission for the extra details still opens purchases.
  denied = /payment_intent/; assert.strictEqual((await unlock(await go("/claim?session_id=" + id("pack")))).plan, "pack");
  denied = /expand/; assert.strictEqual((await unlock(await go("/claim?session_id=" + id("oldprice")))).plan, "pack"); denied = /^$/;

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
