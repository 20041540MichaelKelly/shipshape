// Holds the pages under web/errors/ against the checker they send people to.
// Each old manifest has to be reported, each fixed one has to be clean, and no
// link may lead nowhere.
const assert = require("assert"), fs = require("fs"), path = require("path"), web = path.join(__dirname, "../web");
const E = require("../web/engine.js"), { REMOVED, REFUSED } = require("../scripts/removed.js");
const NEWEST = +/VERIFIED_THROUGH = (\d+)/.exec(fs.readFileSync(path.join(web, "engine.js"), "utf8"))[1];
const check = (yaml, from, to) => E.evaluate(E.parseSource(yaml, "x.yaml"), from, to);

for (const e of REMOVED) {
  const old = /^apiVersion: (\S+)/.exec(e.before)[1], rule = E.RULES.find(r => r.av === old && r.kinds.includes(e.kind));
  assert(rule, `${e.slug}: the checker has no rule for ${old} ${e.kind}`);
  const was = check(e.before, rule.removed - 1, rule.removed), now = check(e.after, rule.removed - 1, NEWEST);
  assert.strictEqual(was.breaking, 1, `${e.slug}: the old manifest is not reported at v1.${rule.removed}`);
  assert.strictEqual(now.findings.length, 0, `${e.slug}: the fixed manifest still has a problem by v1.${NEWEST}`);
  assert.strictEqual(now.scanned, 1, `${e.slug}: the fixed manifest was not read`);
  if (!e.gone) assert.strictEqual(/^apiVersion: (\S+)/.exec(e.after)[1], E.RULES.filter(r => r.kinds.includes(e.kind)).pop().repl, `${e.slug}: not the version the checker recommends`);
}
for (const e of REFUSED) {
  const rule = E.FIELD_RULES.find(f => f.id === e.rule);
  assert.strictEqual(rule.removed, e.since, `${e.slug}: the checker says v1.${rule.removed}`);
  assert.strictEqual(check(e.before, e.since - 1, e.since).findings.map(f => f.rule).join(), e.rule, `${e.slug}: the old manifest is not reported`);
  assert.strictEqual(check(e.after, e.since - 1, NEWEST).findings.length, 0, `${e.slug}: the fixed manifest still has a problem`);
}

const files = ["errors.html", ...fs.readdirSync(path.join(web, "errors")).map(f => "errors/" + f)];
assert.strictEqual(files.length, REMOVED.length + REFUSED.length + 1, "a page is left over or missing");
const titles = new Set();
for (const f of files) {
  const html = fs.readFileSync(path.join(web, f), "utf8"), title = /<title>([^<]+)/.exec(html)[1], about = /name="description" content="([^"]+)/.exec(html)[1];
  assert(!titles.has(title), `${f}: another page has the same title`); titles.add(title);
  assert(about.length < 180 && !/undefined|NaN|\[object/.test(html), `${f}: something is off in the text`);
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    if (/^(https:|mailto:|data:|#)/.test(href)) continue;
    const to = path.join(href[0] === "/" ? web : path.dirname(path.join(web, f)), href.replace(/&amp;/g, "&").split(/[?#]/)[0] || ".");
    assert([to, to + ".html", path.join(to, "index.html")].some(x => fs.existsSync(x) && fs.statSync(x).isFile()), `${f}: ${href} leads nowhere`);
    const via = /via=([^&]+)/.exec(href.replace(/&amp;/g, "&"));
    if (via) assert(/^[a-z0-9-]{1,30}$/.test(via[1]), `${f}: web/app.js ignores via=${via[1]}`);
  }
}
// The pages per release and the one about EKS costs name themselves too, so a
// sale shows which of them brought the buyer.
for (const [f, name] of [["eks-extended-support.html", "eks"], ...fs.readdirSync(path.join(web, "upgrade")).map(f => ["upgrade/" + f, "upgrade-" + f.replace(".html", "").replace(".", "-")])]) {
  const html = fs.readFileSync(path.join(web, f), "utf8"), into = [...html.matchAll(/href="(?:\.\.?\/)(\?[^"#]*)?(#pack)?"/g)].filter(m => m[1] || m[2]);
  assert.strictEqual(into.length, 3, `${f}: expected two links to the checker and one to the Upgrade Pack`);
  for (const [link, query = ""] of into) assert.strictEqual((/via=([a-z0-9-]{1,30})$/.exec(query) || [])[1], name, `${f}: ${link} does not say it came from here`);
}
// What the site and the README may not say: that Shipshape finds everything, or
// a price without the VAT that comes on top.
for (const f of ["../README.md", "index.html", "terms.html", "eks-extended-support.html", ...files, ...fs.readdirSync(path.join(web, "upgrade")).map(f => "upgrade/" + f)]) {
  const words = fs.readFileSync(path.join(web, f), "utf8").replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert(!/(?<!not )\b((finds?|lists?|shows?|checks?|catch(es)?) (everything|every problem|all problems)|everything (else )?that (changes|stops|breaks))\b/i.test(words), `${f}: Shipshape does not find everything`);
  for (const s of words.split(/(?<=[.!?])\s+/)) if (/€\d+/.test(s) && /\b(costs?|once|price)\b/i.test(s)) assert(/VAT/.test(s), `${f}: a price without VAT: ${s.trim().slice(0, 120)}`);
}
console.log(`error pages: ${files.length} checked, all good`);
