// Copyright (c) 2026 Michael Kelly. Not covered by the AGPL: see LICENSE.txt in
// this directory.
//
// The add-on check, what staying costs on Amazon EKS, and the outline of the
// upgrade. Pure functions with no DOM and no network, so the same file runs in
// the page and under Node (test/addons.js).
//
//   var addons = ShipshapeAddons.create(engine, SHIPSHAPE_DATA);
//
// `engine` is the checker in engine.js: parseSource, evaluate and friends.
//
// What the Upgrade Pack sells is not here and not in this repository: which
// version each add-on moves to, the steps with their commands, and the rewritten
// manifests. The server sends that code only to a browser with a paid order
// (GET /pack/pack.js in worker/index.mjs).
var ShipshapeAddons = (function () {
"use strict";

/* ---------- Versions and words ---------- */

function ver(s) {
  var m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(s == null ? "" : s).trim());
  return m ? [+m[1], +m[2], m[3] === undefined ? 0 : +m[3]] : null;
}
function cmp(a, b) {
  var x = ver(a), y = ver(b);
  for (var i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
function minorOf(v) { var x = ver(v); return x[0] + "." + x[1]; }
function newestFirst(list) { return list.slice().sort(function (a, b) { return cmp(b, a); }); }

function longDate(iso) {
  var p = iso.split("-");
  return +p[2] + " " + ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+p[1] - 1] + " " + p[0];
}
function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
function listOf(names, max) { return names.length > max ? names.slice(0, max).join(", ") + " and " + (names.length - max) + " more" : names.join(", "); }

/* ---------- Everything that needs the checker and the tables ---------- */

function create(E, D) {

/* Add-ons */

function imageParts(v) {
  v = String(v || "").split("@")[0];
  var slash = v.lastIndexOf("/"), colon = v.lastIndexOf(":");
  return colon > slash ? { repo: v.slice(0, colon), tag: v.slice(colon + 1) } : { repo: v, tag: "" };
}
function addonForImage(repo) {
  var last = repo.split("/").pop();
  return D.addons.filter(function (a) {
    return a.images.some(function (i) { return i.indexOf("/") === -1 ? last === i : repo === i || repo.slice(-i.length - 1) === "/" + i; });
  })[0];
}
function addonForChart(chart) { return D.addons.filter(function (a) { return a.charts.indexOf(chart) !== -1; })[0]; }

// "charts/vault-0.30.0" is the chart "vault".
function chartId(name) { return String(name).replace(/^.*\//, "").replace(/-v?\d+\.\d+.*$/, ""); }
function isChart(path) { return /^spec\.(source|sources\[\])\.chart$/.test(path) || path === "spec.chart.spec.chart"; }

// Rows of `helm list -A`, as printed or with -o json or -o yaml.
function helmRows(text) {
  var t = text.trim(), rows = [];
  if (t.charAt(0) === "[") {
    try {
      JSON.parse(t).forEach(function (r) { if (r && r.chart) rows.push({ name: r.name, chart: String(r.chart), app: String(r.app_version || "") }); });
    } catch (e) { return []; }
    return rows;
  }
  if (/^\s*(- )?app_version:/m.test(t)) {
    t.split(/^\s*- /m).forEach(function (b) {
      var get = function (key) { var m = new RegExp("^\\s*" + key + ":[ \"']*([^\"'\\r\\n]*)", "m").exec(b); return m ? m[1].trim() : ""; };
      if (get("chart")) rows.push({ name: get("name"), chart: get("chart"), app: get("app_version") });
    });
    return rows;
  }
  t.split(/\r?\n/).forEach(function (l) {
    var m = /^\s*(\S+)\s+\S+\s+\d+\s+.*?\s(?:deployed|failed|superseded|uninstalled|uninstalling|unknown|pending-\S+)\s+(\S+)(?:\s+(\S+))?\s*$/.exec(l);
    if (m) rows.push({ name: m[1], chart: m[2], app: m[3] || "" });
  });
  return rows;
}
// Every known add-on in the input, with its lowest version.
function findAddons(sources, resources) {
  var found = {};
  function add(a, version, where) {
    var m = /^\s*v?(\d+\.\d+(?:\.\d+)?)/.exec(String(version || "")), v = m ? m[1] : null, f = found[a.id];
    if (!f) f = found[a.id] = { addon: a, version: v, where: where };
    else if (v && (!f.version || cmp(v, f.version) < 0)) { f.version = v; f.where = where; }
  }
  resources.forEach(function (r) {
    var chart = {};
    (r.entries || []).forEach(function (e) {
      if (/(^|\.)(containers|initContainers)\[\]\.image$/.test(e.path)) {
        var img = imageParts(e.value), a = addonForImage(img.repo);
        if (a) add(a, img.tag, r.kind + (r.name ? "/" + r.name : ""));
      }
      // Argo CD Applications and Flux HelmReleases name a chart. Only charts
      // numbered like their app say anything about the app's version.
      if (isChart(e.path)) chart.name = e.value;
      if (/^spec\.(source|sources\[\])\.targetRevision$/.test(e.path) || e.path === "spec.chart.spec.version") chart.version = e.value;
      if (chart.name && chart.version) {
        var c = addonForChart(chartId(chart.name));
        if (c) add(c, ["cert-manager", "istio", "karpenter", "keda", "cilium", "external-secrets"].indexOf(c.id) !== -1 ? chart.version : "", r.kind + (r.name ? "/" + r.name : ""));
        chart = {};
      }
    });
  });
  sources.forEach(function (s) {
    helmRows(s.text).forEach(function (row) {
      var a = addonForChart(chartId(row.chart));
      if (a) add(a, row.app, "Helm release " + row.name);
    });
  });
  return D.addons.filter(function (a) { return found[a.id]; }).map(function (a) { return found[a.id]; });
}

// Charts that no table covers, from Helm releases, Argo CD and Flux. Leaving
// them out without a word would read as "nothing wrong with these".
var PART_OF = { base: "istio", cni: "istio", ztunnel: "istio", gateway: "istio", "karpenter-crd": "karpenter", "kyverno-policies": "kyverno" };
function unknownCharts(sources, resources) {
  var ids = [], known = {}, out = [];
  sources.forEach(function (s) { helmRows(s.text).forEach(function (r) { ids.push(chartId(r.chart)); }); });
  resources.forEach(function (r) { (r.entries || []).forEach(function (e) { if (isChart(e.path) && e.value) ids.push(chartId(e.value)); }); });
  ids.forEach(function (id) { var a = addonForChart(id); if (a) known["a:" + a.id] = true; });
  ids.forEach(function (id) { if (!addonForChart(id) && !known["a:" + PART_OF[id]] && out.indexOf(id) === -1) out.push(id); });
  return out;
}

function releases(a) {
  if (a.versions) return newestFirst(Object.keys(a.versions));
  if (a.needs) return newestFirst(Object.keys(a.needs).map(function (k) { return a.needs[k]; }).concat(a.latest).filter(function (v, i, all) { return all.indexOf(v) === i; }));
  return newestFirst(Object.keys(a.built || {}));
}
function band(table, v) { return newestFirst(Object.keys(table || {})).filter(function (k) { return cmp(v, k) >= 0; })[0]; }
// true, false, or null when the project's table does not say.
function supports(a, v, k) {
  if (a.mode === "window") {
    var r = a.versions[minorOf(v)];
    if (r) return k >= r[0] && k <= r[1];
    return cmp(v, releases(a)[0]) > 0 ? null : false;
  }
  if (a.mode === "needs") {
    if (a.needs[k] === undefined) return k > Math.max.apply(null, Object.keys(a.needs)) ? (cmp(minorOf(v), a.latest) > 0 ? null : false) : null;
    if (a.until && a.until[k] && cmp(minorOf(v), a.until[k]) > 0) return false;
    return cmp(v, a.needs[k]) >= 0;
  }
  if (a.mode === "match") return ver(v)[1] === k;
  if (a.mode === "soft") {
    var b = a.built[minorOf(v)];
    return b ? k >= b[0] && k <= b[1] : null;
  }
  var f = band(a.from, v), u = band(a.upTo, v);
  if (f && (!u || cmp(f, u) >= 0)) return k >= a.from[f];
  return u ? k >= a.upTo[u][0] && k <= a.upTo[u][1] : null;
}
function lastSupported(a) {
  if (a.mode === "match") return ver(a.latest)[1];
  if (a.versions) return Math.max.apply(null, Object.keys(a.versions).map(function (v) { return a.versions[v][1]; }));
  if (a.needs) return Math.max.apply(null, Object.keys(a.needs));
  return Infinity;
}
// Made for clusters newer than k. Moving it up would not help.
function tooNew(a, v, k) {
  if (a.mode === "open") { var f = band(a.from, v); return !!f && a.from[f] > k; }
  if (a.mode === "window") { var r = a.versions[minorOf(v)]; return !!r && r[0] > k; }
  return false;
}
// Where the installed version stops on the way from cur to tgt: the first release
// it does not cover ("before", or "after" for one that moves along with the
// cluster), and the first release that no version covers yet ("none").
function stops(a, v, cur, tgt) {
  var end = lastSupported(a), out = [], h;
  if (a.mode === "match") {
    h = Math.max(cur, ver(v)[1]) + 1;
    if (h <= Math.min(tgt, end)) out.push({ hop: h, place: "after" });
    h = Math.max(h, end + 1);
    if (h <= tgt) out.push({ hop: h, place: "none" });
    return out;
  }
  if (a.mode === "soft") {
    var fit = releases(a).filter(function (r) { return supports(a, r, tgt); })[0];
    if (supports(a, v, tgt) === false && cmp(minorOf(v), fit || releases(a)[0]) < 0) out.push({ hop: tgt, place: "after", newer: !!fit });
    return out;
  }
  if (supports(a, v, tgt) !== false || tooNew(a, v, tgt)) return out;
  var newer = releases(a).filter(function (r) { return cmp(r, v) > 0; });
  for (h = tgt; h >= cur && supports(a, v, h) === false;) h--; // the last release it covers
  for (h = Math.max(h, cur) + 1; h <= Math.min(tgt, end); h++) {
    if (a.mode === "open" || newer.some(function (r) { return supports(a, r, h); })) { out.push({ hop: h, place: "before" }); break; }
  }
  if (tgt > end) out.push({ hop: Math.max(end, cur) + 1, place: "none" });
  return out;
}
function addonReport(found, cur, tgt) {
  return found.map(function (f) {
    var a = f.addon, v = f.version, end = lastSupported(a), r = { id: a.id, name: a.name, version: v, where: f.where, src: a.src, stops: [] };
    function set(status, text) { r.status = status; r.text = text; return r; }
    if (!v) return set("unknown", "Found, but its image has no version tag. Check it by hand.");
    var ok = supports(a, v, tgt);
    r.stops = stops(a, v, cur, tgt);
    var none = r.stops.some(function (s) { return s.place === "none"; });
    if (a.retired) return set("retired", "Retired in March 2026 and no longer patched. " + (ok ? "This version was tested on v1." + tgt + "." : end >= tgt ? "This version was not tested on v1." + tgt + "." : "No version was tested past v1." + end + "."));
    if (a.mode === "match") return ok ? set("ok", "Matches v1." + tgt + ".") : none ? set("none", "Its version should match the cluster's, and there is no v1." + tgt + " release yet. The newest is v1." + end + ".") : ver(v)[1] > tgt ? set("check", "Newer than the cluster. Its version should match the cluster's.") : set("move", "Its version should match the cluster's, so it moves with each release.");
    if (a.mode === "soft") {
      if (ok) return set("ok", (a.says === "built" ? "Built" : "Tested") + " against v1." + tgt + ".");
      var b = a.built[minorOf(v)];
      if (!b) return set("unknown", "This version is not in the project's table.");
      return set("check", (a.says === "built" ? "Built" : "Tested") + " against v1." + b[1] + ". The project gives no word on v1." + tgt + (r.stops.length && r.stops[0].newer ? ", but a newer version is " + a.says + " for it." : "."));
    }
    if (ok === null) return set("unknown", "Newer than the table Shipshape checked on " + D.checked + ".");
    if (ok) return set("ok", (a.says === "expected to work" ? "Expected to work" : a.says === "tested" ? "Tested" : "Supported") + " on v1." + tgt + ".");
    if (tooNew(a, v, tgt)) return set("check", "Made for clusters newer than v1." + tgt + ". Check it runs on yours.");
    if (none) return set("none", "No version " + (a.says === "tested" ? "has been tested on" : "supports") + " v1." + tgt + " yet. The highest is v1." + end + ".");
    if (!r.stops.length) return set("check", "Made for clusters newer than v1." + tgt + ". Check it runs on yours.");
    var top = null;
    for (var k = cur; k < tgt; k++) if (supports(a, v, k)) top = k;
    return set("move", top === null ? "Already outside its " + a.says + " range on v1." + cur + "." : "This version stops at v1." + top + ".");
  });
}

/* Cost of staying, on Amazon EKS */

function eksCost(cur, today, clusters) {
  var d = D.eks.dates[cur], extra = Math.round((D.eks.extended - D.eks.standard) * D.eks.hoursPerMonth) * clusters;
  if (!d) return { state: cur < Math.min.apply(null, Object.keys(D.eks.dates)) ? "gone" : "unlisted" };
  return { state: today < d[0] ? "standard" : today < d[1] ? "extended" : "gone", ends: d[0], forced: d[1], monthly: extra };
}

/* The outline of the plan */

var PLATFORMS = { eks: "Amazon EKS", gke: "Google GKE", aks: "Azure AKS", other: "Self-managed" };

// Everything to do before anything moves. This part of the plan is free.
function beforeSteps(platform, unknown, tgt) {
  var steps = [{ title: "Find clients that still call deprecated APIs", text: "Manifests are half the picture. This lists deprecated APIs that controllers, scripts and CI have called since the API server started.",
    cmd: "kubectl get --raw /metrics | grep '^apiserver_requested_deprecated_apis'", src: "https://kubernetes.io/docs/reference/using-api/deprecation-guide/" }];
  if (platform === "eks") {
    steps.push({ title: "Read the EKS upgrade insights", text: "AWS scans the cluster for problems with the next release. An insight can take a day to refresh after you fix something.",
      cmd: "aws eks list-insights --cluster-name CLUSTER", src: "https://docs.aws.amazon.com/eks/latest/userguide/cluster-insights.html" });
    steps.push({ title: "Check the cluster subnets have free addresses", text: "EKS needs up to five free IP addresses in the cluster's subnets to replace the control plane's network interfaces.",
      src: "https://docs.aws.amazon.com/eks/latest/userguide/update-cluster.html" });
  }
  steps.push({ title: "Find disruption budgets that will block a drain", text: "A PodDisruptionBudget that allows no disruptions stops node upgrades part of the way through.",
    cmd: "kubectl get poddisruptionbudgets -A    # look for 0 under ALLOWED DISRUPTIONS", src: "https://kubernetes.io/docs/tasks/run-application/configure-pdb/" });
  steps.push({ title: "Take a backup you have restored from before", text: platform === "other" ? "Snapshot etcd on a control plane node and copy the snapshot off the cluster. The paths below are where kubeadm puts etcd's certificates." : "The provider runs etcd, so back up cluster objects and volumes with a tool such as Velero.",
    cmd: platform === "other" ? "sudo ETCDCTL_API=3 etcdctl snapshot save before-upgrade.db --endpoints=https://127.0.0.1:2379 \\\n  --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key" : "velero backup create before-upgrade", src: platform === "other" ? "https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/" : "https://velero.io/docs/main/backup-reference/" });
  if (unknown.length) steps.push({ title: "Look up the Helm " + (unknown.length === 1 ? "chart" : "charts") + " Shipshape has no data for", text: listOf(unknown, 12) + ". Skip your own apps. For the rest, check on each project's site which Kubernetes versions it supports, up to v1." + tgt + "." });
  steps.push({ title: "Run this plan on a non-production cluster first", text: "Use the same add-on versions and node image as production, or the rehearsal proves little." });
  return steps;
}
// Whether a check from the tables is about this cluster.
function applies(check, platform, text) {
  return !(check.on && check.on.indexOf(platform) === -1) && !(check.if && text.indexOf(check.if) === -1);
}
// What the plan is about, without what the Upgrade Pack adds: no commands, no
// versions to move to and no rewritten files.
function outline(sources, cur, tgt, platform) {
  if (!PLATFORMS[platform]) platform = "other";
  var resources = [], text = sources.map(function (s) { return s.text; }).join("\n").toLowerCase(), hits = {}, at = {}, sections, h;
  sources.forEach(function (s) { resources = resources.concat(E.parseSource(s.text, s.name)); });
  E.hopCounts(E.evaluate(resources, cur, tgt).findings, cur, tgt).forEach(function (x) { hits[x.v] = x.n; });
  addonReport(findAddons(sources, resources), cur, tgt).forEach(function (r) {
    if (r.status === "retired") return;
    if (r.status === "check" && !r.stops.length) (at[tgt] = at[tgt] || []).push("Check " + r.name + " on v1." + tgt);
    r.stops.forEach(function (s) {
      (at[s.hop] = at[s.hop] || []).push(s.place === "none" ? "Decide about " + r.name + ", which has no version for v1." + s.hop + " yet" : s.place === "after" ? "Move " + r.name + " along with the cluster" : "Move " + r.name + " to a version that covers v1." + s.hop);
    });
  });
  var checks = function (h, nodes) { return (D.checks[h] || []).filter(function (c) { return !!c.nodes === nodes && applies(c, platform, text); }).map(function (c) { return c.title; }); };
  sections = [{ id: "before", title: "Before you start", steps: beforeSteps(platform, unknownCharts(sources, resources), tgt) }];
  var onNodes = [];
  for (h = cur + 1; h <= tgt; h++) {
    onNodes = onNodes.concat(checks(h, true));
    sections.push({ id: "v" + h, title: "v1." + (h - 1) + " to v1." + h, lines: [].concat(hits[h] ? ["Change " + plural(hits[h], "resource that stops", "resources that stop") + " working on v1." + h] : [], at[h] || [], checks(h, false),
      ["Upgrade the control plane to v1." + h], platform === "eks" ? ["Update the VPC CNI, CoreDNS and kube-proxy add-ons"] : []) });
  }
  sections.push({ id: "nodes", title: "Nodes to v1." + tgt, lines: onNodes.concat("Move the nodes, in as few rollouts as the version rules allow") });
  return { cur: cur, tgt: tgt, platform: platform, platformName: PLATFORMS[platform], hops: tgt - cur, sections: sections };
}

return { findAddons: findAddons, unknownCharts: unknownCharts, releases: releases, supports: supports, lastSupported: lastSupported, stops: stops, tooNew: tooNew, addonReport: addonReport, eksCost: eksCost,
  beforeSteps: beforeSteps, applies: applies, outline: outline, PLATFORMS: PLATFORMS };
}

/* ---------- Line diff and zip, for the page ---------- */

// Changes are usually a few lines in a long resource, so only the part between
// the first and last difference is compared.
function diff(a, b) {
  var head = 0, tail = 0, most = Math.min(a.length, b.length), same = function (l) { return [" ", l]; };
  while (head < most && a[head] === b[head]) head++;
  while (tail < most - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return a.slice(0, head).map(same).concat(diffLines(a.slice(head, a.length - tail), b.slice(head, b.length - tail)), a.slice(a.length - tail).map(same));
}
function diffLines(a, b) {
  var n = a.length, m = b.length, t = [], i, j, out = [];
  if (n * m > 4e6) return a.map(function (l) { return ["-", l]; }).concat(b.map(function (l) { return ["+", l]; }));
  for (i = n; i >= 0; i--) { t[i] = []; for (j = m; j >= 0; j--) t[i][j] = i === n || j === m ? 0 : a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]); }
  for (i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && a[i] === b[j]) { out.push([" ", a[i]]); i++; j++; }
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) out.push(["-", a[i++]]);
    else out.push(["+", b[j++]]);
  }
  return out;
}
var CRC = null;
function crc32(bytes) {
  if (!CRC) { CRC = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  var r = 0xffffffff;
  for (var i = 0; i < bytes.length; i++) r = CRC[(r ^ bytes[i]) & 255] ^ (r >>> 8);
  return (r ^ 0xffffffff) >>> 0;
}
// A zip with no compression: files is [{name, text}].
function zip(files, when) {
  var enc = new TextEncoder(), parts = [], central = [], offset = 0, d = when || new Date();
  var time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  function le(n, size) { var o = []; for (var i = 0; i < size; i++) o.push(Math.floor(n / Math.pow(256, i)) & 255); return o; }
  files.forEach(function (f) {
    // Names come from the user's files: keep them inside the archive.
    var name = enc.encode(f.name.replace(/\\/g, "/").split("/").filter(function (p) { return p && p !== "." && p !== ".."; }).join("/")), data = enc.encode(f.text), crc = crc32(data);
    var common = [].concat(le(20, 2), le(0x0800, 2), le(0, 2), le(time, 2), le(date, 2), le(crc, 4), le(data.length, 4), le(data.length, 4), le(name.length, 2), le(0, 2));
    var head = new Uint8Array([].concat(le(0x04034b50, 4), common));
    parts.push(head, name, data);
    central.push(new Uint8Array([].concat(le(0x02014b50, 4), le(20, 2), common, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(offset, 4))), name);
    offset += head.length + name.length + data.length;
  });
  var size = central.reduce(function (s, p) { return s + p.length; }, 0);
  var all = parts.concat(central, [new Uint8Array([].concat(le(0x06054b50, 4), le(0, 4), le(files.length, 2), le(files.length, 2), le(size, 4), le(offset, 4), le(0, 2)))]);
  var out = new Uint8Array(all.reduce(function (s, p) { return s + p.length; }, 0)), at = 0;
  all.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}

return { create: create, diff: diff, zip: zip, ver: ver, cmp: cmp, minorOf: minorOf, newestFirst: newestFirst, longDate: longDate, plural: plural, listOf: listOf };
})();
if (typeof module !== "undefined") module.exports = ShipshapeAddons;
