// Runs the in-browser engine from web/index.html under Node against the same
// cases as the Go tests. Usage: node test/web-engine.js web/index.html
const fs = require("fs"), assert = require("assert");
const html = fs.readFileSync(process.argv[2], "utf8");
const src = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const m = { exports: {} };
new Function("module", src)(m);
const E = m.exports;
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
assert.strictEqual(E.coverage(24, 37).length, 0);
const c = E.coverage(14, 38);
assert(c[0].includes("before v1.16") && c[1].includes("Removals in v1.38 are"));
// The bundled example must still give the published numbers.
const ex = html.match(/var EXAMPLE = \[([\s\S]*?)\]\.join/)[1];
const exText = eval("[" + ex + "]").join("\n");
ev = E.evaluate(E.parseSource(exText, "pasted.yaml"), 24, 33);
assert.deepStrictEqual([ev.scanned, ev.breaking, ev.deprecated, ev.ready], [7, 4, 1, 2]);
console.log("web engine: all checks passed");
