// Writes the pages people find from a search: one for each Kubernetes release,
// one on what EKS extended support costs and one for each error an upgrade is
// known for (scripts/removed.js), plus the sitemap. The rest comes from the tables
// the checker uses.
//
//   node scripts/pages.js           write the pages
//   node scripts/pages.js --check   fail if they are out of date (used in CI)
//
// For a new release: add its intro below and its link to web/index.html.
const fs = require("fs"), path = require("path"), web = path.join(__dirname, "../web");
const E = require("../web/engine.js"), D = require("../web/pack/data.js"), S = require("../web/pack/addons.js"), addons = S.create(E, D);
const { REMOVED, REFUSED, tested } = require("./removed.js");
const SITE = "https://shipshapek8s.com/";

const INTRO = {
  33: "No API version that clusters serve by default goes away in v1.33, so most manifests keep working. The work is on the nodes: from this release on AWS publishes no Amazon Linux 2 images. The old Endpoints API also starts to warn.",
  34: "v1.34 removes no API version that clusters serve by default, but it refuses to create an autoscaler that does not say which API group its target is in. It is also a poor place to stop: its last patch came out in October 2026, and on Amazon EKS it already costs extra. Pass through it on the way to v1.35.",
  35: "Manifests that work on v1.34 keep working on v1.35. Nodes are another matter: the kubelet no longer starts on a machine that uses cgroup v1.",
  36: "v1.36 is the one that breaks manifests. It rejects IP and CIDR values that older releases let through, and pods with a gitRepo volume no longer start.",
  37: "Manifests that work on v1.36 keep working on v1.37, unless they use the beta version of VolumeAttributesClass or ServiceCIDR. The surprises are in the kubelet and in monitoring: old flags that stop it from starting, and three metrics that disappear without an error.",
  38: "v1.38 came out on 16 December 2026. It drops the beta version of device claims, makes the strict check on IP and CIDR values permanent, deletes old feature gates and rejects oversized login signing keys."
};
const RELEASES = Object.keys(INTRO).map(Number), LAST_API = Math.max(...E.RULES.filter(r => !r.optional).map(r => r.removed));

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const date = S.longDate, money = n => "$" + n.toLocaleString("en-US"), eks = D.eks, extra = Math.round((eks.extended - eks.standard) * eks.hoursPerMonth);
const src = (href, text = "Source") => `<a href="${esc(href)}">${text}</a>`;
const index = fs.readFileSync(path.join(web, "index.html"), "utf8"), icon = index.match(/<link rel="icon"[^>]+>/g).join("\n"), mark = /<svg width="28"[\s\S]*?<\/svg>/.exec(index)[0];

function page({ file, title, description, body }) {
  const up = "../".repeat(file.split("/").length - 1) || "./";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${file}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}card.png">
<meta property="og:url" content="${SITE}${file}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#13243a">
${icon}
<link rel="stylesheet" href="${up}site.css">
</head>
<body class="plain">
<!-- Written by scripts/pages.js. Edit that, not this file. -->
<header class="bar">
  <a class="brand" href="${up}">${mark}Shipshape</a>
  <nav aria-label="Site"><a href="${up}">Check your cluster</a></nav>
</header>
<main class="text">
${body(up).trim()}
</main>
<footer class="foot">
  <nav aria-label="Upgrade notes">${RELEASES.map(n => `<a href="${up}upgrade/1.${n}">Kubernetes 1.${n}</a>`).join("")}<a href="${up}errors">Errors after an upgrade</a><a href="${up}eks-extended-support">EKS extended support costs</a></nav>
  <nav aria-label="More"><a href="${up}terms">Terms</a><a href="${up}privacy">Privacy</a><a href="mailto:support@shipshapek8s.com">support@shipshapek8s.com</a></nav>
  <p>Kubernetes and K8s are registered trademarks of The Linux Foundation. Shipshape is not affiliated with it, with AWS, or with the add-ons listed here.</p>
</footer>
</body>
</html>
`;
}

// Which versions of an add-on run on v1.<n>, as its own project states it.
function versions(a, n) {
  const byAge = (x, y) => { const p = x.split(".").map(Number), q = y.split(".").map(Number); return p[0] - q[0] || p[1] - q[1]; };
  const span = list => list.length === 1 ? list[0] : list.length === 2 ? list.join(" and ") : `${list[0]} to ${list[list.length - 1]}`;
  if (a.mode === "match") return n <= +a.latest.split(".")[1] ? `1.${n}, the same as the cluster` : null;
  if (a.mode === "needs") return a.needs[n] ? `${a.needs[n]} or later` : null;
  if (a.mode === "open") return `${Object.keys(a.from).filter(v => a.from[v] <= n).sort(byAge).pop()} or later`.replace(/^(\S+)/, v => Object.keys(a.from).sort(byAge).find(f => addons.supports(a, f, n)) || v);
  const table = a.versions || a.built, list = Object.keys(table).filter(v => n >= table[v][0] && n <= table[v][1]).sort(byAge);
  return list.length ? span(list) : null;
}

function release(n) {
  const fields = E.FIELD_RULES.filter(f => f.removed === n), apis = E.RULES.filter(r => r.removed === n), warned = E.FIELD_RULES.filter(f => f.deprecated === n && f.removed !== n);
  const seen = new Set(), broken = fields.filter(f => !seen.has(f.notes) && seen.add(f.notes)), checks = D.checks[n] || [], ends = eks.dates[n], today = D.checked;
  const rows = D.addons.map(a => ({ a, v: versions(a, n) })), without = rows.filter(r => !r.v && !r.a.retired).map(r => r.a.name);
  const fix = f => { const e = REFUSED.find(x => E.FIELD_RULES.find(r => r.id === x.rule).notes === f.notes); return e ? ` <a href="../errors/${e.slug}">The error and the fix</a>` : ""; };
  const item = f => `<li><h3>${esc(f.subject === "CIDR with host bits or leading zeros" ? "IP and CIDR values with leading zeros or host bits" : f.subject.replace(/Volume volume$/, "Volume"))}</h3><p>${esc(f.notes)}${fix(f)}</p></li>`;
  return page({
    file: `upgrade/1.${n}`,
    title: `Kubernetes 1.${n} upgrade: what breaks, and which add-on versions run on it`,
    description: INTRO[n],
    body: up => `
<h1>Upgrading to Kubernetes 1.${n}</h1>
<p class="lede">${esc(INTRO[n])}</p>
<p><a class="button" href="${up}?from=1.${n - 1}&amp;to=1.${n}&amp;via=upgrade-1-${n}">Check your cluster for this upgrade</a></p>
<p class="quiet">Free, and it runs in your browser. Your YAML is never uploaded.</p>

<h2>What stops working in your manifests</h2>
${broken.length || apis.length ? `<ul class="notes">${apis.map(r => `<li><h3>${esc(r.av)} ${esc(r.kinds.join(", "))}</h3><p>${r.repl ? `Use <code>${esc(r.repl)}</code>. ` : ""}${esc(r.notes)}</p></li>`).join("")}${broken.map(item).join("")}</ul>` : `<p>Nothing that Shipshape knows of. v1.${n} removes no API version that clusters serve by default. The last release that did was v1.${LAST_API}.</p>`}
${warned.length ? `<h2>What starts to warn</h2>\n<ul class="notes">${warned.map(item).join("")}</ul>` : ""}
${checks.length ? `<h2>What to check on the cluster</h2>
<ul class="notes">${checks.map(c => `<li><h3>${esc(c.title)}</h3><p>${esc(c.id === "strict-ip-live" ? "Values that come from Terraform, Helm values or a controller need the same look as your manifests: no leading zeros, and no host bits such as 192.168.0.5/24." : c.text)} ${src(c.src)}</p></li>`).join("")}</ul>` : ""}

<h2>Add-on versions that run on v1.${n}</h2>
<p>${without.length ? `${esc(without.length > 1 ? without.slice(0, -1).join(", ") + " and " + without[without.length - 1] : without[0])} ${without.length > 1 ? "have" : "has"} no version for v1.${n} yet. ` : ""}These are each project's own statements, last checked on ${date(today)}.</p>
<div class="scroll"><table>
<thead><tr><th scope="col">Add-on</th><th scope="col">Versions for v1.${n}</th><th scope="col">The project says</th></tr></thead>
<tbody>${rows.map(({ a, v }) => `<tr><th scope="row">${esc(a.name)}</th><td>${v ? esc(v) : a.retired ? "None. Retired in March 2026" : "None yet"}</td><td>${src(a.src, v ? esc(a.says === "built" ? "built against it" : a.says) : a.retired ? "no more releases" : "nothing yet")}</td></tr>`).join("\n")}</tbody>
</table></div>

<h2>How long v1.${n} is supported</h2>
<p>The Kubernetes project ${today > D.eol[n] ? "stopped patching" : "patches"} v1.${n} ${today > D.eol[n] ? "on" : "until"} ${date(D.eol[n])}. ${ends ? `On Amazon EKS standard support ${today >= ends[0] ? "ended" : "ends"} on ${date(ends[0])}. ${today >= ends[0] ? "Since then" : "After that"} a cluster costs ${money(extra)} more a month, until AWS upgrades it on ${date(ends[1])}. ${src(eks.src, "AWS dates")}` : `Amazon EKS does not offer it yet. The newest release there is v1.${Math.max(...Object.keys(eks.dates))}.`}</p>

<h2>Have your upgrade planned</h2>
<p>Paste your manifests and your Helm releases, and Shipshape shows what stops working for free. The <a href="${up}?via=upgrade-1-${n}#pack">Upgrade Pack</a> turns that into a plan: the steps in order, the commands for your platform, the version each known add-on moves to, and your manifests rewritten.</p>
<p><a class="button" href="${up}?from=1.${n - 1}&amp;to=1.${n}&amp;via=upgrade-1-${n}">Check your cluster for this upgrade</a></p>`
  });
}

function extended() {
  const today = D.checked, all = Object.keys(eks.dates).map(Number), state = n => addons.eksCost(n, today, 1).state, stop = all.find(n => state(n) === "standard"), paying = all.filter(n => state(n) === "extended");
  return page({
    file: "eks-extended-support",
    title: "EKS extended support: what it costs, and how to stop paying it",
    description: `EKS charges $${eks.extended.toFixed(2)} an hour instead of $${eks.standard.toFixed(2)} once a release leaves standard support. See which releases pay it, until when, and what ends the charge.`,
    body: up => `
<h1>EKS extended support: what it costs, and how to stop paying it</h1>
<p class="lede">An EKS cluster in extended support costs $${eks.extended.toFixed(2)} an hour instead of $${eks.standard.toFixed(2)}. That is ${money(extra)} more a month for each cluster. The charge ends as soon as the control plane reaches a release in standard support. Your nodes can follow later.</p>
<p><a class="button" href="${up}?from=1.${paying[paying.length - 1]}&amp;to=1.${stop}&amp;platform=eks&amp;via=eks">Check your cluster for v1.${stop}</a></p>
<p class="quiet">Free, and it runs in your browser. Your YAML is never uploaded.</p>

<h2>Which releases pay it</h2>
<p>As of ${date(today)}. ${src(eks.src, "AWS dates")}, ${src(eks.priceSrc, "AWS prices")}.</p>
<div class="scroll"><table>
<thead><tr><th scope="col">Release</th><th scope="col">Standard support</th><th scope="col">AWS upgrades it on</th><th scope="col">Extra each month</th></tr></thead>
<tbody>${all.map(n => `<tr><th scope="row">v1.${n}</th><td>${state(n) === "standard" ? "Until " + date(eks.dates[n][0]) : "Ended " + date(eks.dates[n][0])}</td><td>${date(eks.dates[n][1])}</td><td>${state(n) === "standard" ? "Nothing yet" : money(extra)}</td></tr>`).join("\n")}</tbody>
</table></div>

<h2>How to stop the charge</h2>
<ol>
<li><p>Find the clusters that pay it.</p><pre tabindex="0">aws eks list-clusters
aws eks describe-cluster --name CLUSTER \\
  --query 'cluster.[version,upgradePolicy.supportType]'</pre></li>
<li><p>Check what stops working on the way to v1.${stop}. ${paying.map(n => `<a href="${up}upgrade/1.${n + 1}">v1.${n} to v1.${n + 1}</a>`).join(", ")}.</p></li>
<li><p>Upgrade the control plane, one minor version at a time. The charge ends when it reaches v1.${stop}.</p><pre tabindex="0">aws eks update-cluster-version --name CLUSTER \\
  --kubernetes-version 1.${stop}</pre></li>
<li><p>Move the nodes afterwards. Kubernetes lets them run up to three minor versions behind the control plane. ${src("https://kubernetes.io/releases/version-skew-policy/")}</p></li>
</ol>

<h2>How to never pay it again</h2>
<p>Set the cluster's upgrade policy to <code>STANDARD</code>. AWS then upgrades the control plane when standard support ends instead of charging you. Only do this if an automatic upgrade is acceptable. ${src(eks.src)}</p>
<pre tabindex="0">aws eks update-cluster-config --name CLUSTER \\
  --upgrade-policy supportType=STANDARD</pre>

<h2>Have your upgrade planned</h2>
<p>The <a href="${up}?via=eks#pack">Shipshape Upgrade Pack</a> costs €99 plus VAT, once. That is about what extended support adds to one cluster's bill in nine days. It gives you the steps in order, the commands for your platform, the version each known add-on moves to, and your manifests rewritten.</p>
<p><a class="button" href="${up}?from=1.${paying[paying.length - 1]}&amp;to=1.${stop}&amp;platform=eks&amp;via=eks">Check your cluster first, for free</a></p>`
  });
}

/* Errors after an upgrade */

// The oldest release that costs nothing extra on EKS is where most people head.
const HEAD_FOR = Object.keys(eks.dates).map(Number).find(n => addons.eksCost(n, D.checked, 1).state === "standard");
const kindsOf = e => e.kinds || [e.kind], olds = e => E.RULES.filter(r => r.kinds.some(k => kindsOf(e).includes(k)) && r.removed > 0).sort((a, b) => a.removed - b.removed);
const firstLine = yaml => /^apiVersion: (\S+)/.exec(yaml)[1], and = list => list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0];
const name = e => e.kind ? `no-matches-for-kind-${e.slug}${e.suffix || ""}` : e.slug;

function rest(up, from, to, via) {
  return `<h2>Find the rest before they find you</h2>
<p>A manifest that broke is rarely the only one. Paste yours, and Shipshape shows which of them stop working on the way to v1.${to}, and on which line.</p>
<p><a class="button" href="${up}?from=1.${from}&amp;to=1.${to}&amp;via=${via.slice(0, 30)}">Check all your manifests</a></p>
<p class="quiet">Free, and it runs in your browser. Your YAML is never uploaded. There is also a <a href="https://github.com/marketplace/actions/shipshape-kubernetes-upgrade-checker">GitHub Action</a> that checks every pull request.</p>`;
}

function removed(e) {
  const old = firstLine(e.before), rules = olds(e), mine = rules.find(r => r.av === old && r.kinds.includes(e.kind)), last = Math.max(...rules.map(r => r.removed));
  const now = e.gone ? null : firstLine(e.after), since = e.gone ? null : Math.min(...rules.filter(r => r.repl === now).map(r => r.since)), others = rules.filter(r => r.av !== old && r.kinds.includes(e.kind));
  const meta = /name: (\S+)/.exec(e.before)[1];
  return page({
    file: `errors/${name(e)}`,
    title: `no matches for kind "${e.kind}" in version "${old}": how to fix it`,
    description: e.gone ? `Kubernetes v1.${mine.removed} removed ${e.kind}. What to use instead, with an example, and the fix when the error comes from Helm.` : `Kubernetes v1.${mine.removed} removed ${old}. The manifest before and after, and the fix when the error comes from Helm.`,
    body: up => `
<h1>No matches for kind ${esc(e.kind)} in version ${esc(old)}</h1>
<p class="lede">The cluster is newer than the manifest. Kubernetes v1.${mine.removed} removed <code>${esc(old)}</code> for ${esc(e.kind)}. ${e.gone ? "Nothing with that name replaces it." : `Use <code>${esc(now)}</code>, which works on v1.${since} and later.`}</p>
<pre class="said">error: resource mapping not found for name: "${esc(meta)}" namespace: "" from "${esc(e.slug)}.yaml": no matches for kind "${esc(e.kind)}" in version "${esc(old)}"
ensure CRDs are installed first</pre>
<p>Ignore the last line. Nothing is missing from the cluster, the version in the file is out of date.${others.length ? ` The same goes for ${and(others.map(r => `<code>${esc(r.av)}</code>`))}, gone since ${and([...new Set(others.map(r => "v1." + r.removed))])}.` : ""}</p>

<h2>${e.gone ? "What to do instead" : "How to fix it"}</h2>
<p>${e.change}</p>
<h3>Old, refused since v1.${mine.removed}</h3>
<pre tabindex="0">${esc(e.before)}</pre>
<h3>${e.gone ? "Instead" : `New, works on v1.${since} and later`}</h3>
<pre tabindex="0">${esc(e.after)}</pre>
<ul>${e.more.map(m => `<li>${m}</li>`).join("")}</ul>
${e.convert ? `
<h2>Let kubectl do it</h2>
<p>The <code>convert</code> plugin rewrites a file for you. It is ${src("https://kubernetes.io/docs/reference/using-api/deprecation-guide/#migrate-to-non-deprecated-apis", "a separate download")} next to kubectl. Read the result before you use it: it also writes out defaults that you never set.</p>
<pre class="said">kubectl convert -f ${esc(e.slug)}.yaml --output-version ${esc(now)}</pre>
` : ""}
<h2>When the error comes from Helm</h2>
<p>If it says <code>unable to build kubernetes objects from current release manifest</code>, your chart may already be fine. The old version is in the copy of the last release that Helm keeps in the cluster. Helm's own ${src("https://github.com/helm/helm-mapkubeapis", "mapkubeapis plugin")} corrects that copy. Try it with <code>--dry-run</code> first.</p>
<pre class="said">helm mapkubeapis RELEASE --namespace NAMESPACE --dry-run
helm mapkubeapis RELEASE --namespace NAMESPACE</pre>
<p>Then upgrade to a version of the chart that uses ${e.gone ? "no " + esc(e.kind) : `<code>${esc(now)}</code>`}. ${src("https://helm.sh/docs/topics/kubernetes_apis/", "Helm explains why")}</p>

${rest(up, mine.removed - 1, Math.max(HEAD_FOR, last), "error-" + e.slug)}
<p class="quiet">Tested on ${date(tested)}: v1.34 answers the old manifest with this error, and v1.34 and v1.38 both accept the new one. ${src(`https://kubernetes.io/docs/reference/using-api/deprecation-guide/#${e.guide}`, "Kubernetes: migration guide")}${e.also ? " " + src(...e.also) : ""}</p>`
  });
}

function refused(e) {
  return page({
    file: `errors/${name(e)}`,
    title: `${e.title}: how to fix it in Kubernetes`,
    description: e.lede,
    body: up => `
<h1>${esc(e.title)}</h1>
<p class="lede">${esc(e.lede)}</p>
<pre class="said">${esc(e.error)}</pre>

<h2>How to fix it</h2>
<p>${e.change}</p>
<h3>Before</h3>
<pre tabindex="0">${esc(e.before)}</pre>
<h3>After</h3>
<pre tabindex="0">${esc(e.after)}</pre>
<ul>${e.more.map(m => `<li>${m}</li>`).join("")}</ul>

${rest(up, e.since - 1, Math.max(HEAD_FOR, e.since), "error-" + e.rule)}
<p class="quiet">Tested on ${date(tested)} against v1.34 and v1.38. ${e.sources.map(s => src(...s)).join(" ")} ${E.FIELD_RULES.find(f => f.id === e.rule).removed >= Math.min(...RELEASES) ? `<a href="${up}upgrade/1.${e.since}">What else changes in v1.${e.since}</a>` : ""}</p>`
  });
}

function errors() {
  const groups = [];
  for (const r of E.RULES) {
    const g = groups.find(x => x.kinds.join() === r.kinds.join());
    g ? g.rules.push(r) : groups.push({ kinds: r.kinds, rules: [r] });
  }
  const last = g => Math.max(...g.rules.map(r => r.removed)), end = g => g.rules.reduce((a, r) => r.removed >= a.removed ? r : a).repl;
  const entry = g => REMOVED.find(e => kindsOf(e).some(k => g.kinds.includes(k))), own = (r, first) => REMOVED.find(e => e !== first && r.kinds.includes(e.kind) && firstLine(e.before) === r.av);
  groups.sort((a, b) => last(b) - last(a) || (a.kinds[0] < b.kinds[0] ? -1 : 1));
  return page({
    file: "errors",
    title: "Errors after a Kubernetes upgrade, and how to fix them",
    description: "The API versions Kubernetes has removed since v1.16 and what to use instead, plus the values newer releases refuse. Each with the error, the fix and an example.",
    body: up => `
<h1>Errors after a Kubernetes upgrade, and how to fix them</h1>
<p class="lede">The manifest did not change, the cluster did. Either the API version in the file is gone, or a value in it is no longer allowed.</p>
<p><a class="button" href="${up}?via=errors">Check all your manifests</a></p>
<p class="quiet">Free, and it runs in your browser. Your YAML is never uploaded.</p>

<h2>Values that newer releases refuse</h2>
<ul class="notes">${REFUSED.map(e => `<li><h3><a href="${up}errors/${name(e)}">${esc(e.title)}</a></h3><p>${esc(e.lede)}</p></li>`).join("")}</ul>

<h2>No matches for kind: API versions that are gone</h2>
<p>These are the stable and beta versions that Kubernetes has removed from its own API since v1.16. The last one that clusters served by default went in v1.${LAST_API}. ${src("https://kubernetes.io/docs/reference/using-api/deprecation-guide/")}</p>
<ul class="notes">${groups.map(g => { const e = entry(g), label = esc(g.kinds.join(", ")); return `<li><h3>${e ? `<a href="${up}errors/${name(e)}">${label}</a>` : label}</h3><p>${and(g.rules.map(r => own(r, e) ? `<a href="${up}errors/${name(own(r, e))}"><code>${esc(r.av)}</code></a> (gone since v1.${r.removed})` : `<code>${esc(r.av)}</code> (gone since v1.${r.removed})`))}. ${end(g) ? `Use <code>${esc(end(g))}</code>.` : "Nothing replaces it: use Pod Security Admission or a policy engine."}</p></li>`; }).join("\n")}</ul>

<h2>What if the kind is not in this list?</h2>
<p>Then it is an alpha version, which can go in any release, or it does not belong to Kubernetes itself. In that case the hint in the error is right: the operator that defines it is not installed, or it moved to a newer version of its own. Look at which versions the cluster knows:</p>
<pre class="said">kubectl api-resources | grep -i KIND</pre>`
  });
}

const out = { "eks-extended-support.html": extended(), "errors.html": errors() };
for (const e of REMOVED) out[`errors/${name(e)}.html`] = removed(e);
for (const e of REFUSED) out[`errors/${name(e)}.html`] = refused(e);
for (const n of RELEASES) out[`upgrade/1.${n}.html`] = release(n);
const fixes = [...REFUSED, ...REMOVED].map(e => `errors/${name(e)}`), newer = D.checked > tested ? D.checked : tested;
const urls = ["", ...RELEASES.map(n => `upgrade/1.${n}`).reverse(), "errors", "eks-extended-support", "terms", "privacy"];
out["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls, ...fixes].map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${/^errors/.test(u) ? newer : D.checked}</lastmod></url>`).join("\n")}\n</urlset>\n`;

const missing = urls.slice(1).filter(u => !index.includes(`href="${u}"`)).concat(fixes.filter(u => !out["errors.html"].includes(`href="./${u}"`)));
if (missing.length) { console.error("web/index.html does not link to " + missing.join(", ")); process.exit(1); }
const stale = Object.keys(out).filter(f => !fs.existsSync(path.join(web, f)) || fs.readFileSync(path.join(web, f), "utf8") !== out[f]);
if (process.argv.includes("--check")) {
  if (stale.length) { console.error("Out of date, run node scripts/pages.js: " + stale.join(", ")); process.exit(1); }
  console.log("pages: up to date");
} else {
  for (const dir of ["upgrade", "errors"]) fs.mkdirSync(path.join(web, dir), { recursive: true });
  for (const f of stale) fs.writeFileSync(path.join(web, f), out[f]);
  console.log(stale.length ? "wrote " + stale.join(", ") : "pages: up to date");
}
