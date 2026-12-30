// Runs the in-browser engine under Node against the same cases as the Go
// tests: node test/web-engine.js
const fs = require("fs"), assert = require("assert");
const E = require("../web/engine.js");
// Same cases as the Go tests.
const svc = `apiVersion: v1
kind: Service
metadata:
  name: legacy-gw
spec:
  selector: {app: gw}
  externalIPs:
  - 192.0.2.4
---
apiVersion: v1
kind: Service
metadata:
  name: empty-list
spec:
  externalIPs: []
---
apiVersion: v1
kind: Service
metadata:
  name: null-value
spec:
  externalIPs:
  type: ClusterIP
---
apiVersion: v1
kind: Service
metadata:
  name: nested-list
spec:
  externalIPs:
    - 192.0.2.9
`;
let ev = E.evaluate(E.parseSource(svc, "svc.yaml"), 33, 36);
assert.deepStrictEqual(ev.findings.map(f => f.res.name), ["legacy-gw", "nested-list"]);
assert.strictEqual(ev.scanned, 4); assert.strictEqual(ev.ready, 2);
assert.strictEqual(E.evaluate(E.parseSource(svc, "svc.yaml"), 30, 35).findings.length, 0);
assert(E.markdownReport(ev, 33, 36).includes("`spec.externalIPs`"));
const js = '{"apiVersion":"v1","kind":"List","items":[{"apiVersion":"v1","kind":"Service","metadata":{"name":"a"},"spec":{"externalIPs":["192.0.2.1"]}},{"apiVersion":"v1","kind":"Service","metadata":{"name":"b"},"spec":{"externalIPs":[]}}]}';
ev = E.evaluate(E.parseSource(js, "svc.json"), 35, 37);
assert.deepStrictEqual(ev.findings.map(f => f.res.name), ["a"]);
const cfg = `apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
---
apiVersion: v1
kind: Config
---
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
---
apiVersion: kind.x-k8s.io/v1alpha4
kind: Cluster
---
apiVersion: v1
kind: ConfigMap
metadata: {name: real}
`;
ev = E.evaluate(E.parseSource(cfg, "k.yaml"), 30, 33);
assert.strictEqual(ev.ignored, 4); assert.strictEqual(ev.scanned, 1); assert.strictEqual(ev.ready, 1);
assert.strictEqual(E.coverage(24, 38).length, 0);
const c = E.coverage(14, 39);
assert(c[0].includes("before v1.16") && c[1].includes("Removals in v1.39 are"));
// Field rules: the same fixture and expectations as fields_test.go.
const path = require("path");
const fieldsSrc = fs.readFileSync(path.join(__dirname, "fields.yaml"), "utf8");
const id = f => f.rule ? "field/" + f.rule : (f.status === "notice" ? "deprecated-api/" : "removed-api/") + f.res.apiVersion + "/" + f.res.kind;
const summarize = r => r.findings.map(f => `${f.res.kind}/${f.res.name} ${id(f)} ${E.label(f)} @${f.fieldLine || f.res.line || 0}`).sort();
ev = E.evaluate(E.parseSource(fieldsSrc, "fields.yaml"), 35, 36);
assert.deepStrictEqual(summarize(ev), [
  "CronJob/backup field/apparmor-annotation Annotation deprecated since v1.30 @38",
  "CronJob/backup field/volume-rbd Not working since v1.31 @46",
  "Deployment/docs field/seccomp-annotation Ignored since v1.25 @16",
  "Deployment/docs field/volume-gitrepo Breaks at v1.36 @25",
  "Deployment/old-and-gitrepo field/volume-gitrepo Breaks at v1.36 @127",
  "Deployment/old-and-gitrepo removed-api/extensions/v1beta1/Deployment Already not served on v1.16+ @118",
  "Ingress/api field/ingress-nginx-annotations Controller retired @87",
  "Ingress/shop field/ingress-nginx-annotations Controller retired @78",
  "IngressClass/nginx field/ingress-nginx-class Controller retired @96",
  "PersistentVolume/shared field/volume-cephfs Not working since v1.31 @57",
  "Pod/legacy-ebs field/volume-awselasticblockstore In-tree driver removed in v1.27 @70",
].sort());
assert.deepStrictEqual([ev.scanned, ev.breaking, ev.deprecated, ev.ready], [10, 4, 4, 2]);
let early = summarize(E.evaluate(E.parseSource(fieldsSrc, "fields.yaml"), 22, 24)).join("\n");
assert(early.includes("Deployment/docs field/volume-gitrepo Deprecated, stops working in v1.36 @25"));
assert(early.includes("Deployment/docs field/seccomp-annotation Deprecated since v1.19 @16"));
assert(!early.includes("awselasticblockstore") && !early.includes("apparmor"));
const later = summarize(E.evaluate(E.parseSource(fieldsSrc, "fields.yaml"), 30, 31)).join("\n");
assert(later.includes("field/volume-rbd Breaks at v1.31") && later.includes("field/volume-cephfs Breaks at v1.31"));
const jd = '{"apiVersion":"apps/v1","kind":"Deployment","metadata":{"name":"j"},"spec":{"template":{"metadata":{"annotations":{"container.seccomp.security.alpha.kubernetes.io/app":"runtime/default"}},"spec":{"volumes":[{"name":"gitRepo","emptyDir":{}},{"name":"src","gitRepo":{"repository":"x"}}]}}}}';
assert.deepStrictEqual(summarize(E.evaluate(E.parseSource(jd, "d.json"), 35, 36)),
  ["Deployment/j field/seccomp-annotation Ignored since v1.25 @0", "Deployment/j field/volume-gitrepo Breaks at v1.36 @0"]);
assert(E.markdownReport(ev, 35, 36).includes("| Breaks at v1.36 | Deployment/docs | `gitRepo volume` |"));

// Strict IP and CIDR values: the same table and fixture as ip_test.go.
JSON.parse(fs.readFileSync(path.join(__dirname, "addresses.json"), "utf8")).forEach(c => {
  assert.strictEqual(E.looseValue("ip", c.value), c.ip, "ip " + c.value);
  assert.strictEqual(E.looseValue("cidr", c.value), c.cidr, "cidr " + c.value);
});
// Quotes inside inline values. The same file and list are in fields_test.go.
const quotes = E.parseSource(fs.readFileSync(path.join(__dirname, "quotes.yaml"), "utf8"), "quotes.yaml"), entry = {};
quotes.forEach(r => r.entries.forEach(e => { entry[r.name + " " + e.path] = e.value; }));
for (const [k, want] of Object.entries({
  "talker metadata.annotations.note": 'say "hi", then go', "talker metadata.annotations.other": "it's, fine",
  "talker metadata.annotations.plain": "don't stop", "talker metadata.annotations.after": "here",
  "disk metadata.annotations.size": '5" wide', "disk metadata.annotations.by": "me",
  "split metadata.annotations.a": "b # not a comment", "split metadata.annotations.c": "it's",
  "over-lines metadata.labels.app": "web", "over-lines spec.type": "ClusterIP",
  "disk spec.containers[].command[]": 'echo "a, b" }', "disk spec.volumes[].downwardAPI.items[].path": 'a 5" disk, old' })) assert.strictEqual(entry[k], want, k);
const quoted = summarize(E.evaluate(quotes, 28, 36));
assert(quoted.includes("Pod/disk field/volume-gitrepo Breaks at v1.36 @12") && quoted.includes("Service/over-lines field/strict-ip Breaks at v1.36 @31"), quoted.join("\n"));

// Values that newer API servers refuse. The same file and list are in fields_test.go.
const stricterSrc = fs.readFileSync(path.join(__dirname, "stricter.yaml"), "utf8");
assert.deepStrictEqual(summarize(E.evaluate(E.parseSource(stricterSrc, "stricter.yaml"), 28, 34)), [
  "CronJob/report field/cron-timezone Breaks at v1.29 @8",
  "CustomResourceDefinition/things.example.com field/crd-cabundle Breaks at v1.31 @62",
  "HorizontalPodAutoscaler/inline field/hpa-target-group Breaks at v1.34 @25",
  "HorizontalPodAutoscaler/rollout field/hpa-target-group Breaks at v1.34 @32",
  "HorizontalPodAutoscaler/web field/hpa-target-group Breaks at v1.34 @17"]);
assert.strictEqual(E.evaluate(E.parseSource(stricterSrc, "stricter.yaml"), 24, 28).breaking, 0);

const strictSrc = fs.readFileSync(path.join(__dirname, "strict-ip.yaml"), "utf8");
assert.deepStrictEqual(summarize(E.evaluate(E.parseSource(strictSrc, "strict-ip.yaml"), 35, 36)), [
  "Endpoints/legacy deprecated-api/v1/Endpoints Deprecated since v1.33 @52",
  "Endpoints/legacy field/strict-ip Breaks at v1.36 @60",
  "NetworkPolicy/egress-list field/strict-cidr Breaks at v1.36 @26",
  "NetworkPolicy/office field/strict-cidr Breaks at v1.36 @11",
  "Pod/hosts field/strict-ip Breaks at v1.36 @68",
  "Service/lb field/strict-cidr Breaks at v1.36 @48",
].sort());
const before = E.evaluate(E.parseSource(strictSrc, "strict-ip.yaml"), 33, 35);
assert.deepStrictEqual([before.breaking, before.deprecated], [0, 5]);

const inline = "apiVersion: v1\nkind: Pod\nmetadata: {name: inline}\nspec:\n  volumes:\n  - {name: src, gitRepo: {repository: \"https://example.com/a.git\"}}\n  containers: [{name: app, image: busybox}]\n";
assert.deepStrictEqual(summarize(E.evaluate(E.parseSource(inline, "i.yaml"), 35, 36)), ["Pod/inline field/volume-gitrepo Breaks at v1.36 @6"]);
assert(E.parseSource(inline, "i.yaml")[0].entries.some(e => e.path === "spec.containers[].image" && e.value === "busybox"));

// Regressions: a block scalar as a list item, and nested flow mappings.
const q = E.parseSource("apiVersion: v1\nkind: Pod\nmetadata:\n  name: q\n  annotations: {outer: {container.seccomp.security.alpha.kubernetes.io/a: x}}\nspec:\n  containers:\n  - args:\n    - |\n      volumes:\n      - gitRepo: {}\n    name: c\n", "q.yaml")[0].entries.map(e => e.path).join("\n");
assert(!q.includes("args[].volumes"));
assert(q.includes("metadata.annotations.outer.container.seccomp.security.alpha.kubernetes.io/a"));
assert(q.includes("spec.containers[].name"));

// Beta versions a cluster serves only where someone switched them on, and what
// no rule can vouch for: counted as not checked, never as ready.
const optional = E.parseSource(fs.readFileSync(path.join(__dirname, "optional.yaml"), "utf8"), "o.yaml");
ev = E.evaluate(optional, 34, 38);
assert.deepStrictEqual(ev.findings.map(f => `${f.res.kind}/${f.res.name} ${E.label(f)} ${f.repl} ${f.auto}`).sort(), [
  "ResourceClaim/gpu Breaks at v1.38 resource.k8s.io/v1 false",
  "ServiceCIDR/extra Breaks at v1.37 networking.k8s.io/v1 true",
  "ValidatingAdmissionPolicyBinding/replicas Already not served on v1.34+ admissionregistration.k8s.io/v1 true",
  "VolumeAttributesClass/fast Breaks at v1.37 storage.k8s.io/v1 true",
]);
assert.deepStrictEqual([ev.scanned, ev.breaking, ev.unchecked, ev.ready], [8, 4, 3, 1]);
assert(E.markdownReport(ev, 34, 38).includes("- Not checked (custom resources, and alpha or beta versions): 3\n"));

// A document that is indented as a whole, and a list at the top of a file.
ev = E.evaluate(E.parseSource(fs.readFileSync(path.join(__dirname, "indented.yaml"), "utf8"), "i.yaml"), 34, 38);
assert.deepStrictEqual([ev.scanned, ev.breaking, ev.ready], [3, 2, 1]);
assert(ev.findings.every(f => f.rule === "strict-cidr" && !f.res.nested));

// The bundled example must still give the published numbers.
const html = fs.readFileSync(path.join(__dirname, "../web/index.html"), "utf8");
const exText = html.match(/<textarea id="src"[^>]*>\n?([\s\S]*?)<\/textarea>/)[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
ev = E.evaluate(E.parseSource(exText, "pasted.yaml"), 34, 37);
assert.deepStrictEqual([ev.scanned, ev.breaking, ev.deprecated, ev.ready, ev.unchecked], [6, 2, 2, 2, 0]);
console.log("web engine: all checks passed");
