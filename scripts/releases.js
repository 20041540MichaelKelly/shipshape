// Compares the tables in web/pack/data.js with what has been released on
// GitHub, so they can be updated before a customer notices. Needs git and a
// network connection. Exits 1 when something is out of date.
//
//   node scripts/releases.js
const { execFileSync } = require("child_process"), D = require("../web/pack/data.js");
const newestHere = +/MAX_VER = (\d+)/.exec(require("fs").readFileSync(require("path").join(__dirname, "../web/engine.js"), "utf8"))[1];
const REPOS = { // add-on id: repository and what comes before the version in its tags
  "cert-manager": ["cert-manager/cert-manager", "v"], istio: ["istio/istio", ""], "argo-cd": ["argoproj/argo-cd", "v"], cilium: ["cilium/cilium", "v"],
  karpenter: ["aws/karpenter-provider-aws", "v"], keda: ["kedacore/keda", "v"], kyverno: ["kyverno/kyverno", "v"],
  "ingress-nginx": ["kubernetes/ingress-nginx", "controller-v"], "cluster-autoscaler": ["kubernetes/autoscaler", "cluster-autoscaler-"],
  "external-secrets": ["external-secrets/external-secrets", "v"], "kube-state-metrics": ["kubernetes/kube-state-metrics", "v"],
  "metrics-server": ["kubernetes-sigs/metrics-server", "v"], "external-dns": ["kubernetes-sigs/external-dns", "v"],
  "aws-load-balancer-controller": ["kubernetes-sigs/aws-load-balancer-controller", "v"], velero: ["velero-io/velero", "v"]
};
const order = (x, y) => { const [a, b] = x.split(".").map(Number), [c, d] = y.split(".").map(Number); return a - c || b - d; };
const minor = v => v.split(".").slice(0, 2).join(".");
// Minor versions with a final release, oldest first.
function finals([repo, prefix]) {
  const tags = execFileSync("git", ["ls-remote", "--tags", "https://github.com/" + repo], { encoding: "utf8", maxBuffer: 1e8, stdio: ["ignore", "pipe", "ignore"] });
  return [...new Set([...tags.matchAll(new RegExp(`refs/tags/${prefix}(\\d+\\.\\d+)\\.\\d+(?:\\^\\{\\})?$`, "gm"))].map(m => m[1]))].sort(order);
}
const news = [];
for (const a of D.addons) {
  const out = finals(REPOS[a.id]), listed = [...Object.keys(a.versions || a.built || {}), ...Object.values(a.needs || {}).map(minor), a.latest].filter(Boolean).sort(order);
  for (const v of new Set(listed)) if (!out.includes(v)) news.push(`${a.name} ${v} is in the table but has no final release`);
  // Add-ons with an open-ended range need no row for each version.
  if (a.mode !== "open") for (const v of out) if (order(v, listed[listed.length - 1]) > 0) news.push(`${a.name} ${v} is out: ${a.src}`);
}
for (const v of finals(["kubernetes/kubernetes", "v"])) if (+v.split(".")[1] > newestHere) news.push(`Kubernetes ${v} is out: add its rules, checks and dates`);
const last = Object.keys(D.eol).map(Number).sort((a, b) => b - a)[0], age = Math.round((Date.now() - Date.parse(D.checked)) / 864e5);
console.log(`Tables checked ${D.checked}, ${age} days ago. They cover Kubernetes up to v1.${last}.`);
console.log(news.length ? news.join("\n") : "Nothing newer has been released.");
process.exit(news.length ? 1 : 0);
