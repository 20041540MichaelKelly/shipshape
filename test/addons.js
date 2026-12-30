// Tests the add-on check, the outline and the example: node test/addons.js
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
const E = require("../web/engine.js"), S = require("../web/pack/addons.js"), D = require("../web/pack/data.js"), X = require("../web/pack/example.js"), addons = S.create(E, D);
const html = read("web/index.html"), maxVer = +read("web/engine.js").match(/MAX_VER = (\d+)/)[1];

/* The tables */
for (const a of D.addons) {
  assert(/^https:\/\//.test(a.src), a.id + " has no source");
  for (const [v, r] of Object.entries(a.versions || a.built || {})) assert(/^\d+\.\d+$/.test(v) && r[0] <= r[1], `${a.id} ${v}`);
}
for (const [h, list] of Object.entries(D.checks)) for (const c of list) assert(+h >= 24 && c.id && c.title && c.text && /^https:\/\//.test(c.src), `check ${c.id} in v1.${h}`);
const ids = Object.values(D.checks).flat().map(c => c.id);
assert.strictEqual(new Set(ids).size, ids.length, "duplicate check id");
assert(D.eol[maxVer], "no end-of-life date for the newest release the page offers");

/* What is sold is not in this repository */
assert.deepStrictEqual(fs.readdirSync(path.join(root, "web/pack")).sort(), ["LICENSE.txt", "addons.js", "data.js", "example.js"], "web/pack is served to everyone: the Upgrade Pack does not belong there");
for (const f of ["web/app.js", "web/pack/addons.js", "web/pack/data.js"]) for (const sold of ["update-cluster-version", "update-nodegroup-version", "nodepool upgrade", "clusters upgrade", "kubeadm upgrade", "nominalConcurrencyShares", "seccompProfile:"]) assert(!read(f).includes(sold), `${f} contains "${sold}"`);
assert(!Object.values(D.checks).flat().some(c => c.cmd) && !D.addons.some(a => a.pace), "commands and upgrade advice belong to the Upgrade Pack");

/* The shapes `helm list -A` is pasted in */
const releases = [["cert-manager", "cert-manager", "4", "2026-03-11 09:14:22.481223 +0000 UTC", "deployed", "cert-manager-v1.16.1", "v1.16.1"], ["argocd", "argocd", "12", "2026-02-02 10:00:00.1 +0100 CET", "failed", "argo-cd-7.8.2", "v2.14.2"]];
const table = join => ["NAME NAMESPACE REVISION UPDATED STATUS CHART APPVERSION".split(" "), ...releases].map(r => r.map(c => c.padEnd(38)).join(join)).join("\n");
const asJson = releases.map(r => ({ name: r[0], namespace: r[1], revision: r[2], updated: r[3], status: r[4], chart: r[5], app_version: r[6] }));
const asYaml = asJson.map(r => "- " + Object.keys(r).sort().map(k => `${k}: ${k === "revision" ? `"${r[k]}"` : r[k]}`).join("\n  ")).join("\n");
for (const [shape, text] of Object.entries({ printed: table("\t"), spaces: table(" "), prompt: "me@laptop:~$ helm list -A\n" + table("\t") + "\nme@laptop:~$ ", windows: table("\t").replace(/\n/g, "\r\n"), json: JSON.stringify(asJson, null, 2), yaml: asYaml }))
  assert.deepStrictEqual(addons.findAddons([{ name: "helm list", text }], E.parseSource(text, "helm list")).map(f => f.addon.name + " " + f.version), ["cert-manager 1.16.1", "Argo CD 2.14.2"], shape);

/* What stops where */
// Every add-on, from every version in its table, over every upgrade path.
for (const a of D.addons) {
  const known = [...Object.keys(a.versions || a.built || {}), ...Object.keys(a.from || {}), ...Object.values(a.needs || {}), a.latest, "0.1"].filter(Boolean), end = addons.lastSupported(a);
  for (const v of new Set(known)) for (let cur = 24; cur < maxVer; cur++) for (let tgt = cur + 1; tgt <= maxVer; tgt++) {
    const r = addons.addonReport([{ addon: a, version: v, where: "x" }], cur, tgt)[0], at = `${a.id} ${v} from v1.${cur} to v1.${tgt}`, first = r.stops.find(s => s.place === "before"), none = r.stops.find(s => s.place === "none");
    assert(r.text && !/undefined|NaN|Infinity/.test(r.text), at); assert(!("moves" in r) && !JSON.stringify(r.stops).includes("to"), at + ": where it moves to is not said here");
    if (addons.supports(a, v, tgt)) assert.strictEqual(r.stops.length, 0, at + ": stops, but covers the target");
    if (first) { assert(addons.supports(a, v, tgt) === false && first.hop > cur && first.hop <= tgt, at); for (let k = first.hop; k <= tgt; k++) assert.strictEqual(addons.supports(a, v, k), false, at + ": covers v1." + k + " after it stops"); }
    if (none) assert(none.hop > end && none.hop <= tgt, at + ": says no version covers v1." + none.hop);
  }
}
const helm = `NAME                NAMESPACE     REVISION  UPDATED                                 STATUS    CHART                      APP VERSION
cert-manager        cert-manager  4         2026-01-20 14:02:10.553123 +0000 UTC    deployed  cert-manager-v1.18.2       v1.18.2
cluster-autoscaler  kube-system   7         2026-03-03 10:11:12.123123 +0000 UTC    deployed  cluster-autoscaler-9.52.0  1.34.1
ingress-nginx       ingress       9         2026-02-27 08:30:00.000001 +0000 UTC    deployed  ingress-nginx-4.14.1       1.14.1
istiod              istio-system  5         2026-02-14 12:00:00.123456 +0000 UTC    deployed  istiod-1.28.2              1.28.2
keda                keda          2         2025-12-01 11:22:33.445566 +0000 UTC    deployed  keda-2.19.0                2.19.0
postgres            data          21        2026-04-01 07:07:07.070707 +0000 UTC    deployed  postgresql-16.4.2          17.2.0
`;
const found = (text, cur, tgt) => addons.addonReport(addons.findAddons([{ name: "x", text }], E.parseSource(text, "x")), cur, tgt);
const rows = found(helm, 34, 37), stops = id => rows.find(r => r.id === id).stops.map(s => [s.hop, s.place]);
assert.deepStrictEqual(rows.map(r => [r.id, r.version, r.status]), [["cert-manager", "1.18.2", "move"], ["istio", "1.28.2", "move"], ["keda", "2.19.0", "none"], ["ingress-nginx", "1.14.1", "retired"], ["cluster-autoscaler", "1.34.1", "move"]]);
assert.deepStrictEqual([stops("cert-manager"), stops("istio"), stops("keda"), stops("cluster-autoscaler")], [[[35, "before"]], [[35, "before"]], [[35, "before"], [37, "none"]], [[35, "after"]]]);
assert.deepStrictEqual(found('[{"name":"cm","namespace":"x","revision":"1","updated":"","status":"deployed","chart":"cert-manager-v1.22.0","app_version":"v1.22.0"}]', 34, 38).map(r => r.status), ["ok"]);
// Images, including digests, registry ports, mirrors and look-alikes.
const images = list => "apiVersion: apps/v1\nkind: Deployment\nmetadata: {name: d}\nspec:\n  template:\n    spec:\n      containers:\n" + list.map((i, n) => `      - {name: c${n}, image: "${i}"}\n`).join("");
assert.deepStrictEqual(found(images(["quay.io/jetstack/cert-manager-controller:v1.12.3@sha256:abc", "registry.local:5000/kedacore/keda:2.16.1", "docker.io/istio/pilot:1.30.1-distroless", "public.ecr.aws/karpenter/controller:1.6.2", "example.com/autopilot/pilot:9.9.9", "example.com/controller:1.0.0", "registry.k8s.io/metrics-server/metrics-server@sha256:abc"]), 34, 36)
  .map(r => [r.id, r.version, r.status]), [["cert-manager", "1.12.3", "move"], ["istio", "1.30.1", "ok"], ["karpenter", "1.6.2", "move"], ["keda", "2.16.1", "move"], ["metrics-server", null, "unknown"]]);
// Too new for the cluster is not the same as too old.
assert.deepStrictEqual(found(images(["registry.k8s.io/metrics-server/metrics-server:v0.8.0", "quay.io/jetstack/cert-manager-controller:v1.22.0"]), 24, 27).map(r => [r.id, r.status, r.stops.length, r.text]), ["cert-manager", "metrics-server"].map(n => [n, "check", 0, "Made for clusters newer than v1.27. Check it runs on yours."]));
// Argo CD Applications name a chart version.
assert.deepStrictEqual(found("apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata: {name: cm}\nspec:\n  source:\n    chart: cert-manager\n    targetRevision: v1.19.1\n", 33, 35).map(r => [r.id, r.version, r.status]), [["cert-manager", "1.19.1", "ok"]]);
// An open-ended project is only wrong when the version is too old.
assert.deepStrictEqual(found(images(["registry.k8s.io/external-dns/external-dns:v0.8.0", "registry.k8s.io/metrics-server/metrics-server:v0.6.4"]), 33, 36).map(r => [r.id, r.status]), [["metrics-server", "ok"], ["external-dns", "move"]]);

/* Charts without data are named. Istio's other charts belong to it. */
const unknown = text => addons.unknownCharts([{ name: "h", text }], E.parseSource(text, "h"));
const helmList = charts => "NAME\tNAMESPACE\tREVISION\tUPDATED\tSTATUS\tCHART\tAPP VERSION\n" + charts.map((c, i) => `r${i}\tx\t1\t2026-01-01 10:00:00.1 +0000 UTC\tdeployed\t${c}\t1.0.0`).join("\n");
const mixed = helmList(["istiod-1.28.2", "base-1.28.2", "vault-0.30.0", "storefront-1.2.3", "vault-0.30.0", "constructor-1.0.0"]);
assert.deepStrictEqual(unknown(mixed), ["vault", "storefront", "constructor"]);
assert.deepStrictEqual(unknown(helmList(["base-1.28.2"])), ["base"], "a chart called base is only Istio's next to istiod");
assert.deepStrictEqual(unknown(helm), ["postgresql"]);
assert.deepStrictEqual(unknown("apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: x\nspec:\n  sources:\n    - chart: vault\n      targetRevision: 0.30.0\n    - chart: keda\n      targetRevision: 2.19.0\n---\napiVersion: helm.toolkit.fluxcd.io/v2\nkind: HelmRelease\nmetadata:\n  name: y\nspec:\n  chart:\n    spec:\n      chart: ./charts/podinfo\n"), ["vault", "podinfo"]);

/* Cost of staying */
assert.deepStrictEqual(addons.eksCost(34, "2026-12-28", 3), { state: "extended", ends: "2026-12-02", forced: "2027-12-02", monthly: 1095 });
for (const [v, day, state] of [[34, "2026-12-01", "standard"], [34, "2026-12-02", "extended"], [31, "2026-12-28", "gone"], [38, "2026-12-28", "unlisted"]]) assert.strictEqual(addons.eksCost(v, day, 1).state, state);

/* The outline: what the plan is about, without what the Upgrade Pack adds */
const pdb = "apiVersion: policy/v1beta1\nkind: PodDisruptionBudget\nmetadata: {name: a}\n";
const o = addons.outline([{ name: "h", text: helm }, { name: "p.yaml", text: pdb }], 24, 37, "eks"), leg = id => o.sections.find(s => s.id === id);
assert.deepStrictEqual(o.sections.map(s => s.id), ["before", ...Array.from({ length: 13 }, (_, i) => "v" + (25 + i)), "nodes"]);
assert(leg("before").steps.length === 7 && leg("before").steps.every(s => s.title && s.text) && leg("before").steps.some(s => s.text.startsWith("postgresql. Skip your own apps.")));
assert(leg("v25").lines.includes("Change 1 resource that stops working on v1.25") && leg("v37").lines.includes("Decide about KEDA, which has no version for v1.37 yet") && leg("nodes").lines.includes("Check every node uses cgroup v2"));
for (const pf of ["eks", "gke", "aks", "other", "nonsense"]) { const text = JSON.stringify(addons.outline([{ name: "h", text: helm }], 24, 38, pf).sections.slice(1)); assert(!/undefined|null|NaN|cmd|kubectl get|1\.22,/.test(text), pf); }
assert.strictEqual(addons.outline([], 34, 35, "gke").sections.length, 3);

/* The example's finished plan belongs to the example on the page, and to these tables */
const box = id => new RegExp(`<textarea[^>]*id="${id}"[^>]*>([\\s\\S]*?)</textarea>`).exec(html)[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const stale = "web/pack/example.js is out of date: run the build of the Upgrade Pack with --example";
assert.strictEqual(X.input, require("crypto").createHash("sha256").update(box("src") + "\n" + box("helm")).digest("hex").slice(0, 16), stale); assert.strictEqual(X.checked, D.checked, stale);
assert.deepStrictEqual(Object.keys(X.plans), Object.keys(addons.PLATFORMS)); assert.strictEqual(X.plans.eks.cost.stopsAt, 35);
assert.strictEqual(addons.eksCost(X.plans.eks.cost.stopsAt, new Date().toISOString().slice(0, 10), 1).state, "standard", "the example says which release ends the extended support charge, and that has changed");
for (const p of Object.values(X.plans)) assert(p.markdown.includes("{{today}}") && p.steps > 10);

/* The page names the add-ons that the tables cover, and counts them right */
const covered = /<p>Add-ons: ([^<]*)\.<\/p>/.exec(html)[1];
assert.deepStrictEqual(covered.split(/, | and /).sort(), D.addons.map(a => a.name).sort());
assert(html.includes(`Which of ${D.addons.length} common add-ons have to move`));

/* Zip and diff */
const zip = Buffer.from(S.zip([{ name: "../k8s/a.yaml", text: "kind: é\n" }, { name: "b.yaml", text: "" }], new Date(2026, 11, 28, 12, 0, 0)));
const os = require("os"), cp = require("child_process"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "pack-"));
fs.writeFileSync(path.join(dir, "t.zip"), zip);
const list = cp.spawnSync("python3", ["-I", "-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print([(i.filename,z.read(i).decode()) for i in z.infolist()])", path.join(dir, "t.zip")], { encoding: "utf8" });
if (!list.error) assert.strictEqual(list.stdout.trim(), "[('k8s/a.yaml', 'kind: é\\n'), ('b.yaml', '')]", list.stderr);
fs.rmSync(dir, { recursive: true });
assert.deepStrictEqual(S.diff(["a", "b", "c"], ["a", "x", "c"]), [[" ", "a"], ["-", "b"], ["+", "x"], [" ", "c"]]);
console.log("add-ons, outline and example: all checks passed");
