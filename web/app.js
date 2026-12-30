// The checker page: reads the inputs, runs the checks and draws the results.
// Everything stays in this tab. The page's Content-Security-Policy (_headers)
// has connect-src 'none', so nothing here could be sent even by mistake.
(function () {
"use strict";

var $ = function (id) { return document.getElementById(id); };
var engine = { parseSource: parseSource, evaluate: evaluate, label: label, looseValue: looseValue, hopCounts: hopCounts };
var addons = ShipshapeAddons.create(engine, SHIPSHAPE_DATA), plural = ShipshapeAddons.plural, longDate = ShipshapeAddons.longDate;
// The Upgrade Pack is not part of this page. pack is set when the server has
// sent it, which it only does for a paid order, and order is what it answered.
var pack = null, order = null, asked = { busy: false, ref: "", at: 0 };
var src = $("src"), helm = $("helm"), cur = $("cur"), tgt = $("tgt"), platform = $("platform"), clusters = $("clusters");
var EXAMPLE = { src: src.value, helm: helm.value, cur: SHIPSHAPE_EXAMPLE.cur, tgt: SHIPSHAPE_EXAMPLE.tgt, platform: "eks" };
var files = [], isExample = true, tab = "plan", now = null, ticked = {}, whole = {};

function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function today() { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
function money(n) { return "$" + n.toLocaleString("en-US"); }
function some(list) { return list.length > 8 ? list.slice(0, 7).concat(list.length - 7 + " more") : list; }
function names(list) { return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1]; }
// Browser storage can be switched off, full or blocked, and none of it matters
// enough to stop the page.
function recall(store, key) { try { return JSON.parse(window[store].getItem(key)); } catch (e) { return null; } }
function keep(store, key, value) { try { window[store].setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }
function forget(store, key) { try { window[store].removeItem(key); } catch (e) { /* nothing to forget */ } }

// The page after paying leaves a note that this browser has an order. The note
// opens nothing: the server checks the order itself, with a cookie that scripts
// cannot read (worker/index.mjs).
function note() {
  var n = null;
  try { n = JSON.parse(decodeURIComponent(/(?:^|; )ss-pack=([^;]+)/.exec(document.cookie)[1])); } catch (e) { /* not bought here */ }
  return n && n.exp * 1000 > Date.now() ? n : null;
}
function askForPack() {
  var n = note(), script;
  // Ask again for another order, or after a minute when there was no answer.
  if (!n || pack || asked.busy || (asked.ref === n.ref && Date.now() - asked.at < 60000)) return;
  asked = { busy: true, ref: n.ref, at: Date.now() };
  window.SHIPSHAPE_ORDER = null;
  script = document.createElement("script");
  script.src = "pack/pack.js";
  script.onload = script.onerror = function () {
    asked.busy = false; script.remove();
    order = window.SHIPSHAPE_ORDER || { state: "unavailable" };
    if (order.state === "open" && window.ShipshapePack) pack = window.ShipshapePack.create(engine, SHIPSHAPE_DATA, addons, ShipshapeAddons);
    else if (order.state === "open") order = { state: "unavailable" };
    run();
  };
  document.head.appendChild(script);
}

/* ---------- Reading and running ---------- */

function sources() {
  var list = [];
  if (src.value.trim()) list.push({ name: "pasted.yaml", text: src.value });
  if (helm.value.trim()) list.push({ name: "helm list", text: helm.value });
  return list.concat(files);
}
function run() {
  var c = +cur.value, t = +tgt.value, list = sources(), resources = [];
  keep("localStorage", "ss-cur", c); keep("localStorage", "ss-tgt", t); keep("localStorage", "ss-platform", platform.value);
  list.forEach(function (s) { resources = resources.concat(parseSource(s.text, s.name)); });
  var found = addons.findAddons(list, resources), up = t > c;
  now = {
    cur: c, tgt: t, up: up, sources: list,
    result: evaluate(resources, c, t), whole: evaluate(resources, c, MAX_VER), addons: up ? addons.addonReport(found, c, t) : [], unknown: up ? addons.unknownCharts(list, resources) : [],
    clusters: Math.min(999, Math.max(1, Math.floor(+clusters.value) || 1))
  };
  whole = {};
  now.any = now.result.scanned > 0 || now.result.findings.length > 0 || found.length > 0;
  now.plan = up && now.any ? written(list, c, t) : null;
  now.outline = up && now.any && !now.plan ? addons.outline(list, c, t, platform.value) : null;
  $("exTag").hidden = !isExample;
  $("clustersField").hidden = platform.value !== "eks";
  drawCost(); drawVerdict(); drawScale(); drawFindings(); drawAddons(); drawPack();
}

// The finished plan: from the Upgrade Pack, or the example's, which is stored.
function written(list, c, t) {
  if (pack) return pack.open({ sources: list, cur: c, tgt: t, platform: platform.value, today: today(), clusters: now.clusters });
  var x = SHIPSHAPE_EXAMPLE, p = isExample && c === x.cur && t === x.tgt && x.plans[platform.value];
  return p ? Object.assign({}, p, { items: x.items, files: x.files, today: today(), markdown: p.markdown.replace("{{today}}", longDate(today())) }) : null;
}

/* ---------- What waiting costs ---------- */

function drawCost() {
  var c = now.cur, t = now.tgt, box = $("cost"), head = "", body = "", calm = false, day = today();
  var link = function (href, text) { return ' <a href="' + esc(href) + '">' + text + "</a>"; }, eks = SHIPSHAPE_DATA.eks;
  if (platform.value === "eks") {
    var x = addons.eksCost(c, day, now.clusters), newest = Math.max.apply(null, Object.keys(eks.dates));
    if (x.state === "extended") {
      var stop = c + 1; while (addons.eksCost(stop, day, 1).state === "extended") stop++;
      head = "Staying on v1." + c + " costs " + money(x.monthly) + " a month more";
      body = "EKS standard support for v1." + c + " ended on " + longDate(x.ends) + ", so AWS bills $" + eks.extended.toFixed(2) + " an hour for " + (now.clusters === 1 ? "the cluster" : "each cluster") + " instead of $" + eks.standard.toFixed(2) + ". The charge stops when the control plane reaches v1." + stop + "." + link(eks.priceSrc, "AWS prices");
    } else if (x.state === "standard") {
      calm = true; head = "EKS standard support for v1." + c + " ends on " + longDate(x.ends);
      body = "From then on AWS charges " + money(x.monthly) + " a month more for " + (now.clusters === 1 ? "the cluster" : "these clusters") + "." + link(eks.src, "AWS dates");
    } else if (x.state === "gone") {
      head = "EKS no longer runs v1." + c;
      body = "AWS upgrades clusters itself when extended support ends, so check which release yours is on now." + link(eks.src, "AWS dates");
    }
    if (t > newest) body += (body ? "<br>" : "") + "v1." + t + " is not on EKS yet. The newest release there is v1." + newest + ".";
  } else {
    var end = SHIPSHAPE_DATA.eol[c], over = end && day > end;
    calm = !over;
    if (end) { head = over ? "Kubernetes v1." + c + " no longer gets security patches" : "Kubernetes v1." + c + " gets patches until " + longDate(end); body = (over ? "The project stopped patching it on " + longDate(end) + "." : "") + (platform.value === "other" ? "" : (over ? " " : "") + "Your provider may support it for longer."); }
  }
  box.hidden = !head && !body;
  box.className = "cost" + (calm ? " calm" : "");
  box.innerHTML = (head ? "<b>" + esc(head) + "</b>" : "") + body;
}

/* ---------- Verdict ---------- */

function drawVerdict() {
  var r = now.result, t = now.tgt, box = $("verdict"), cls = "", head, say = [];
  var first = now.addons.filter(function (a) { return a.status === "move" && a.stops[0].place !== "after"; }), along = now.addons.filter(function (a) { return a.status === "move" && a.stops[0].place === "after"; });
  var none = now.addons.filter(function (a) { return a.status === "none"; }), retired = now.addons.filter(function (a) { return a.status === "retired"; });
  var broken = r.findings.filter(function (f) { return f.status === "broken"; }).map(function (f) { return f.res; }).filter(function (x, i, all) { return all.indexOf(x) === i; }).length;
  if (!now.up) { head = "Pick a release newer than v1." + now.cur; say.push("The release you are upgrading to has to come after the one your cluster runs."); }
  else if (!now.any) { head = "Nothing to check yet"; say.push(now.unknown.length ? "Shipshape has no data for " + names(some(now.unknown)) + ". Paste your manifests to see which of them stop working." : r.templated ? "These " + plural(r.templated, "resource") + " still have template values in them. Run helm template and paste its output." : "Paste manifests or your Helm releases above. Each resource needs an apiVersion and a kind."); }
  else {
    var stops = r.breaking || first.length || none.length, judged = r.scanned - r.unchecked, blank = !judged && !r.findings.length && !now.addons.length;
    cls = stops ? "bad" : r.deprecated || retired.length ? "warn" : "good";
    if (blank) cls = "";
    head = blank ? "Nothing here that Shipshape checks" : stops ? "Not ready for v1." + t : cls === "warn" ? "Ready for v1." + t + ", with loose ends" : "Ready for v1." + t;
    if (r.breaking) say.push((r.breaking > r.scanned ? plural(r.breaking, "nested resource") : r.breaking + " of " + plural(r.scanned, "resource")) + (r.breaking === 1 ? " stops" : " stop") + " working on the way." + (broken ? " " + (broken === r.breaking ? "That is already true on v1." : broken + " already " + (broken === 1 ? "fails" : "fail") + " on v1.") + now.cur + "." : ""));
    else if (judged > 0) say.push(r.unchecked ? plural(judged, "resource") + " that Shipshape checks " + (judged === 1 ? "keeps" : "keep") + " working." : judged === 1 ? "Your resource keeps working." : "All " + judged + " resources keep working.");
    if (first.length) say.push(names(first.map(function (a) { return a.name; })) + (first.length === 1 ? " has" : " have") + " to be upgraded first.");
    if (none.length) say.push(names(none.map(function (a) { return a.name; })) + (none.length === 1 ? " has" : " have") + " no version for v1." + t + " yet.");
    if (along.length) say.push(names(along.map(function (a) { return a.name; })) + (along.length === 1 ? " moves" : " move") + " along with the cluster.");
    if (retired.length) say.push(names(retired.map(function (a) { return a.name; })) + " is retired and gets no more patches.");
    if (!stops && r.deprecated) say.push(plural(r.deprecated, "resource") + (r.deprecated === 1 ? " uses" : " use") + " something deprecated.");
  }
  var aside = [];
  if (now.any && r.unchecked) aside.push("Not checked: " + plural(r.unchecked, "resource") + " that " + (r.unchecked === 1 ? "is custom or uses" : "are custom or use") + " an alpha or beta version.");
  if (now.any && r.templated) aside.push("Skipped " + plural(r.templated, "resource") + " that still " + (r.templated === 1 ? "has" : "have") + " template values.");
  if (now.any && r.ignored) aside.push("Left out " + plural(r.ignored, "configuration file") + ", such as a Kustomization, which " + (r.ignored === 1 ? "is" : "are") + " not cluster resources.");
  if (now.any && now.unknown.length) aside.push("Not checked: " + names(some(now.unknown)) + ". Shipshape has no data for " + (now.unknown.length === 1 ? "this Helm chart." : "these Helm charts."));
  if (now.up) aside = aside.concat(r.caveats);
  box.className = "verdict " + cls;
  box.innerHTML = "<h2>" + esc(head) + "</h2><p>" + esc(say.join(" ")) + "</p>" + aside.map(function (x) { return '<p class="quiet">' + esc(x) + "</p>"; }).join("");
}

/* ---------- The draught scale ---------- */

var WAVE = '<svg viewBox="0 0 120 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h120v7q-5 6-10 0t-10 0-10 0-10 0-10 0-10 0-10 0-10 0-10 0-10 0-10 0-10 0z"/></svg>';
function drawScale() {
  var c = now.cur, t = now.tgt, day = today(), eol = SHIPSHAPE_DATA.eol, html = "", wet = false;
  var hits = {}, movers = {}, stuck = {};
  hopCounts(now.whole.findings, c, MAX_VER).forEach(function (h) { hits[h.v] = h.n; });
  now.addons.forEach(function (a) { a.stops.forEach(function (m) { if (a.status === "retired" || m.place === "after") return; var to = m.place === "none" ? stuck : movers; (to[m.hop] = to[m.hop] || []).push(a.name); }); });
  for (var v = MAX_VER; v >= c; v--) {
    if (!wet && day > eol[v]) { wet = true; html += '<li class="waterline">' + WAVE + "Below this line, no more security patches</li>"; }
    var lines = [], n = hits[v] || 0;
    if (v === c) lines.push("<b>Your cluster</b>", day > eol[v] ? '<span class="stop">Last patched ' + longDate(eol[v]) + "</span>" : "<span>Patched until " + longDate(eol[v]) + "</span>");
    else if (v > t) lines.push("<span>" + (n ? plural(n, "more problem") : "Nothing more breaks") + "</span>");
    else {
      if (v === t) lines.push("<b>Your target</b>");
      if (n) lines.push('<span class="stop">' + plural(n, "resource stops", "resources stop") + " working</span>");
      if (movers[v]) lines.push('<span class="move">Move ' + esc(names(movers[v])) + " first</span>");
      if (stuck[v]) lines.push('<span class="stop">' + esc(names(stuck[v])) + (stuck[v].length === 1 ? " has" : " have") + " no version for it</span>");
      if (!n && !movers[v] && !stuck[v]) lines.push("<span>" + (now.any ? "No manifest breaks" : "Nothing checked yet") + "</span>");
    }
    var inner = '<span class="num">1.' + v + '</span><span class="what">' + lines.join("") + "</span>", cls = "mark" + (v === c ? " here" : v === t ? " goal" : v > t ? " later" : "");
    html += '<li class="' + (wet ? "under" : "") + '">' + (v === c ? '<div class="' + cls + '">' + inner + "</div>" : '<button type="button" class="' + cls + '" data-v="' + v + '" aria-pressed="' + (v === t) + '">' + inner + "</button>") + "</li>";
  }
  if (!wet) html += '<li class="waterline">' + WAVE + "v1." + (c - 1) + " and older get no more security patches</li>";
  if (!wet && day <= (eol[c - 1] || "")) html = html.replace("v1." + (c - 1) + " and older get", "Older releases get");
  $("marks").innerHTML = html;
}

/* ---------- Resources ---------- */

// Thousands of results would freeze the page, so a long list starts short.
function firstOf(list, key) { return whole[key] ? list : list.slice(0, 200); }
function showAll(list, key) { return firstOf(list, key).length < list.length ? '<button type="button" class="plainbtn" data-all="' + key + '">Show all ' + list.length.toLocaleString("en-US") + "</button>" : ""; }
function tone(f) { return f.status === "broken" || f.status === "blocker" ? "bad" : f.status === "warning" ? "warn" : "note"; }
function drawFindings() {
  var r = now.result, list = $("findings");
  list.innerHTML = firstOf(r.findings, "findings").map(function (f) {
    var x = f.res, line = f.fieldLine || x.line;
    var swap = '<p class="swap' + (f.field ? "" : " api") + '"><del>' + esc(f.field || x.apiVersion) + "</del> " + (f.repl ? "<ins>" + esc(f.repl) + "</ins>" : "<span>no replacement API</span>") + "</p>";
    var text = [f.notes || (f.auto ? "Only the apiVersion changes." : ""), advice(f, now.cur)].filter(Boolean).join(" ");
    return '<li><span class="tag ' + tone(f) + '">' + esc(label(f)) + "</span><div><h3>" + esc(x.kind + (x.name ? "/" + x.name : "")) + "</h3>" + swap + "<p>" + esc(text) + '</p><p class="quiet"><code>' + esc(x.file + (line ? ":" + line : "")) + "</code>" + (x.namespace ? " in namespace " + esc(x.namespace) : "") + (x.nested ? ", inside another resource" : "") + "</p></div></li>";
  }).join("");
  var more = showAll(r.findings, "findings");
  if (more) list.insertAdjacentHTML("beforeend", "<li>" + more + "</li>");
  if (!r.findings.length) list.innerHTML = "<li><p>" + (r.scanned > r.unchecked ? "Nothing that Shipshape checks in your manifests is removed, deprecated or rejected on the way to v1." + now.tgt + "." : r.scanned ? "Your manifests hold only custom resources, or alpha and beta versions. Shipshape does not check those." : "Paste your manifests to see which of them stop working.") + "</p></li>";
  var autos = r.findings.some(function (f) { return f.auto; });
  $("btnReport").disabled = !now.any;
  $("btnFix").hidden = !autos;
  if (!autos) showSafe(false); else if (!$("safe").hidden) fillSafe();
}
function showSafe(on) { $("safe").hidden = !on; $("btnFix").setAttribute("aria-expanded", String(on)); $("btnFix").textContent = on ? "Hide quick fixes" : "Show quick fixes"; if (on) fillSafe(); }
function fillSafe() {
  var n = 0, manual = now.result.findings.filter(function (f) { return !f.auto && f.status !== "notice"; }).length, list = now.sources.filter(function (s) { return s.name !== "helm list"; });
  $("safeOut").value = list.map(function (s) { var x = applyFixes(s.text, s.name, now.result.findings); n += x.count; return (list.length > 1 ? "# ----- " + s.name + " -----\n" : "") + x.text; }).join("\n");
  $("safeNote").textContent = plural(n, "apiVersion line") + " changed." + (manual ? " " + plural(manual, "other finding") + (manual === 1 ? " needs" : " need") + " more than that and " + (manual === 1 ? "is" : "are") + " untouched." : "");
}

/* ---------- Add-ons ---------- */

var ADDON = { ok: ["good", "Ready"], move: ["bad", "Upgrade first"], none: ["bad", "No version yet"], retired: ["warn", "Retired"], check: ["warn", "Check"], unknown: ["note", "Check by hand"] };
function drawAddons() {
  var known = SHIPSHAPE_DATA.addons.map(function (a) { return a.name; }), rank = ["none", "move", "retired", "check", "unknown", "ok"];
  var rows = now.addons.slice().sort(function (a, b) { return rank.indexOf(a.status) - rank.indexOf(b.status); });
  $("addons").innerHTML = rows.map(function (a) {
    var tag = ADDON[a.status], with_ = a.status === "move" && a.stops[0].place === "after";
    return '<li><span class="tag ' + (with_ ? "warn" : tag[0]) + '">' + (with_ ? "Moves along" : tag[1]) + "</span><div><h3>" + esc(a.name + (a.version ? " " + a.version : "")) + "</h3><p>" + esc(a.text) + ' <a href="' + esc(a.src) + '">Source</a></p></div></li>';
  }).join("") + (now.unknown.length ? '<li><span class="tag note">Not checked</span><div><h3>' + esc(names(some(now.unknown))) + "</h3><p>Shipshape knows " + known.length + " add-ons, and " + (now.unknown.length === 1 ? "this is not one of them. Unless it is your own app, look up on the project's site" : "these are not among them. Skip your own apps, and look up on each project's site") + " which Kubernetes versions it supports.</p></div></li>" : "") || "<li><p>" + (now.up ? (helm.value.trim() ? "Shipshape found no Helm release in what you pasted. " : "") + "Paste the output of <code>helm list -A</code> above. Shipshape knows " + known.length + " add-ons: " + esc(names(known)) + "." : "Pick a newer release first.") + "</p></li>";
  var moving = rows.filter(function (a) { return a.status === "move" || a.status === "none"; }).length;
  $("addonsNext").innerHTML = moving ? 'Which version each one moves to, and before which release, is in <a href="#pack">the Upgrade Pack</a>.' : "";
}

/* ---------- The Upgrade Pack ---------- */

var LOCK = '<svg class="lock" viewBox="0 0 15 17" aria-hidden="true"><path d="M2 7V5a5.5 5.5 0 0 1 11 0v2h1.500v10H.5V7zm2.500 0h6V5a3 3 0 0 0-6 0z"/></svg>';
var BUY = document.querySelector("[data-buy]").textContent;
function stepKey(s, st) { return s.id + "|" + st.title; }
function command(cmd) { return '<div class="cmd"><pre tabindex="0">' + esc(cmd) + '</pre><button type="button" data-copycmd>Copy</button></div>'; }
function source(href) { return href ? ' <a href="' + esc(href) + '">Source</a>' : ""; }
function gate(what) {
  return '<div class="gate"><h3 class="title">' + what + '</h3><p>It runs in your browser too, so what you pasted stays here. One payment covers every cluster your company runs, for 12 months.</p><p><a class="button" href="buy/pack?from=gate" data-buy>' + esc(BUY) + '</a></p><p class="quiet">What you pasted is still here when you come back from checkout. Full refund within 14 days.</p></div>';
}
// What the server says when an order does not open the Pack.
var CLOSED = {
  ended: "Your Upgrade Pack ran for 12 months and has ended.",
  refunded: "This purchase was refunded, so the Upgrade Pack is closed in this browser.",
  disputed: "The payment for this Upgrade Pack is disputed, so it is closed. Email support@shipshapek8s.com if that is a mistake.",
  closed: "This unlock link was closed. Email support@shipshapek8s.com for a new one.",
  full: "This unlock link has been opened in too many browsers. Email support@shipshapek8s.com and we will sort it out.",
  unavailable: "We cannot check your purchase right now. Reload this page in a few minutes, or email support@shipshapek8s.com."
};

function drawPack() {
  var p = now.plan, o = now.outline, sheet = $("sheet"), waiting = asked.busy, said = !pack && !waiting && order && CLOSED[order.state] || "";
  $("ask").hidden = $("buyRow").hidden = !!pack || waiting || !!said && order.state !== "ended" && order.state !== "refunded";
  $("packTitle").textContent = pack || waiting ? "Your Upgrade Pack" : "Get your upgrade planned for you";
  $("packLede").textContent = pack ? "Open until " + longDate(new Date(order.exp * 1000).toISOString().slice(0, 10)) + ". Reference " + order.ref + "." : waiting ? "Checking your purchase." : said ||
    "The steps in order, with the commands for your platform. The version each known add-on moves to, and when. Your manifests rewritten so they work on both sides of the upgrade. " +
    (p ? "This is the complete Pack for the example cluster." : isExample ? "The example is written out for v1." + EXAMPLE.cur + " to v1." + EXAMPLE.tgt + "." : "Below is the outline of yours.");
  $("tabPlan").setAttribute("aria-selected", String(tab === "plan")); $("tabFiles").setAttribute("aria-selected", String(tab === "files"));
  $("tabPlan").tabIndex = tab === "plan" ? 0 : -1; $("tabFiles").tabIndex = tab === "files" ? 0 : -1;
  sheet.setAttribute("aria-labelledby", tab === "plan" ? "tabPlan" : "tabFiles");
  if (!p && !o) { sheet.innerHTML = "<p>" + (now.up ? "Paste your manifests or Helm releases, and the plan for your cluster " + (pack ? "is written here." : "is outlined here.") : "Pick a release newer than v1." + now.cur + " to get a plan.") + "</p>"; return; }
  // Keep the legs the reader opened when only the input changed.
  var opened = Array.prototype.map.call(sheet.querySelectorAll("details.leg[open]"), function (d) { return d.id; }), drawn = sheet.querySelector("details.leg") !== null;
  sheet.innerHTML = p ? (tab === "plan" ? planHtml(p) : filesHtml(p)) : tab === "plan" ? outlineHtml(o) : changesHtml();
  if (drawn && tab === "plan") Array.prototype.forEach.call(sheet.querySelectorAll("details.leg"), function (d) { d.open = opened.indexOf(d.id) !== -1; });
}
function tools() {
  return '<div class="tools row"><button type="button" class="plainbtn" data-do="zip">Download everything</button>' + (tab === "plan" ? '<button type="button" class="plainbtn" data-do="md">Copy as Markdown</button><button type="button" class="plainbtn" data-do="print">Print or save as PDF</button>' : "") + "</div>";
}
function heading(p) { return '<h3 class="title">v1.' + p.cur + " to v1." + p.tgt + " on " + (p.platform === "other" ? "your own cluster" : esc(p.platformName)) + "</h3>"; }
function legHtml(s, i, note, body) { return '<details class="leg" id="leg-' + s.id + '"' + (i < 2 ? " open" : "") + "><summary>" + esc(s.title) + " <small>" + note + "</small></summary>" + (s.intro ? "<p>" + esc(s.intro) + "</p>" : "") + '<ul class="steps">' + body + "</ul></details>"; }
function stepHtml(s, st, j) {
  var id = "s-" + s.id + "-" + j, key = stepKey(s, st), done = ticked[key];
  return '<li class="' + (done ? "done" : "") + '"><input type="checkbox" id="' + id + '" data-key="' + esc(key) + '"' + (done ? " checked" : "") + '><div><label for="' + id + '"' + (st.main ? ' class="main"' : "") + ">" + esc(st.title) + "</label>" + (st.text ? "<p>" + esc(st.text) + source(st.src) + "</p>" : "") + (st.cmd ? command(st.cmd) : "") + "</div></li>";
}
function planHtml(p) {
  ticked = isExample ? {} : recall("localStorage", "ss-ticks-" + p.cur + "-" + p.tgt) || {};
  var html = tools() + heading(p) + '<ul class="facts">';
  html += "<li>" + plural(p.steps, "step") + " in order" + (p.decisions.length ? ", " + plural(p.decisions.length, "decision") + " to make first" : "") + "</li>";
  html += "<li>" + plural(p.hops, "control plane upgrade") + ", " + (p.savedRollouts ? plural(p.rollouts, "node rollout") + " instead of " + p.hops : plural(p.rollouts, "node rollout")) + "</li>";
  if (p.rewritten) html += "<li>" + plural(p.rewritten, "manifest") + " rewritten</li>";
  if (p.cost && p.cost.state === "extended" && p.cost.stopsAt) html += "<li>The extended support charge of " + money(p.cost.monthly) + " a month ends at v1." + p.cost.stopsAt + "</li>";
  html += "</ul>";
  if (p.decisions.length) {
    html += '<details class="leg" id="leg-decide" open><summary>Decide first <small>' + p.decisions.length + '</small></summary><ul class="steps">' + p.decisions.map(function (d) {
      return '<li><span></span><div><p class="t">' + esc(d.title) + "</p><p>" + esc(d.text) + source(d.src) + "</p>" + (d.where || d.blocks ? '<p class="quiet">' + (d.blocks ? "Needed before v1." + d.blocks + ". " : "") + (d.where ? "<code>" + esc(d.where) + "</code>" : "") + "</p>" : "") + "</div></li>";
    }).join("") + "</ul></details>";
  }
  html += p.sections.map(function (s, i) { return legHtml(s, i, plural(s.steps.length, "step"), s.steps.map(function (st, j) { return stepHtml(s, st, j); }).join("")); }).join("");
  if (p.ingress.length) {
    var ways = { yes: 0, gateway: 0, no: 0, unlisted: 0 }; p.ingress.forEach(function (r) { ways[r.how]++; });
    html += '<details class="leg" id="leg-ingress"><summary>Leaving Ingress NGINX <small>' + plural(p.ingress.length, "annotation") + "</small></summary><p>What Kubernetes' own ingress2gateway tool does with the annotations you use: " + ways.yes + " converted, " + ways.gateway + " that depend on the gateway you choose, " + (ways.no + ways.unlisted) + " that need a decision.</p>" +
      '<div class="scroll"><table><thead><tr><th scope="col">Ingress</th><th scope="col">Annotation</th><th scope="col">Value</th><th scope="col">Moving to Gateway API</th></tr></thead><tbody>' + p.ingress.map(function (r) { return "<tr><td>" + esc(r.ingress) + "</td><td><code>" + esc(r.key) + "</code></td><td><code>" + esc(r.value) + "</code></td><td>" + esc(r.says) + "</td></tr>"; }).join("") + "</tbody></table></div></details>";
  }
  return html + '<p class="quiet written">Written ' + longDate(p.today) + ". Compatibility tables checked " + longDate(p.checked) + '.</p><table class="signoff"><tbody><tr><td>Cluster</td><td></td><td>Change window</td><td></td></tr><tr><td>Approved by</td><td></td><td>Date</td><td></td></tr></tbody></table>';
}
// What anyone sees for their own cluster: the first part of the plan, and what
// the rest is about.
function outlineHtml(o) {
  ticked = {};
  return heading(o) + '<p class="facts">The first part is written out. The rest is the outline.</p>' + o.sections.map(function (s, i) {
    if (s.steps) return legHtml(s, i, plural(s.steps.length, "step"), s.steps.map(function (st, j) { return stepHtml(s, st, j); }).join(""));
    return legHtml(s, i, "outline", s.lines.map(function (l) { return "<li>" + LOCK + '<div><p class="t">' + esc(l) + "</p></div></li>"; }).join(""));
  }).join("") + gate("The Upgrade Pack writes the rest: the commands, the versions to move to and your manifests") + (isExample ? again() : "");
}
function again() { return '<p><button type="button" class="plainbtn" data-do="example">Show the example\'s finished plan</button></p>'; }

function changeHtml(it, cur) {
  var before = it.before;
  return '<div class="change"><h3>' + esc(it.name) + '</h3><p class="quiet"><code>' + esc(it.where) + "</code></p>" + it.versions.map(function (v) {
    var out = (it.versions.length > 1 || v.at > cur ? "<p>From v1." + v.at + ":</p>" : "") + (v.ask.length ? "<ul>" + v.ask.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>" : "") + diffHtml(before, v.lines);
    before = v.lines;
    return out;
  }).join("") + "</div>";
}
function filesHtml(p) {
  var done = p.items.filter(function (i) { return i.done; }), rest = p.items.filter(function (i) { return !i.done; });
  if (!p.items.length) return "<p>Nothing in your manifests needs rewriting for v1." + p.tgt + ".</p>";
  return (done.length ? tools() : "") + '<h3 class="title">' + (done.length ? plural(done.length, "manifest") + " rewritten" : "Nothing here can be rewritten for you") + '</h3><p class="facts">Comments, order and quoting stay as they were. Only the lines that have to change do.</p>' +
    firstOf(done, "files").map(function (it) { return changeHtml(it, p.cur); }).join("") + showAll(done, "files") +
    (rest.length ? '<div class="change"><h3>Not rewritten</h3><ul>' + rest.map(function (it) { return "<li><b>" + esc(it.name) + "</b>: " + esc(it.why) + "</li>"; }).join("") + "</ul></div>" : "");
}
function changesHtml() {
  var list = now.result.findings.filter(function (f) { return f.status !== "notice"; }).map(function (f) { return f.res; }).filter(function (r, i, all) { return all.indexOf(r) === i; });
  if (!list.length) return "<p>Nothing in your manifests needs rewriting for v1." + now.tgt + ".</p>" + (isExample ? again() : "");
  var sample = SHIPSHAPE_EXAMPLE.items.filter(function (i) { return i.done; })[0];
  return '<h3 class="title">' + plural(list.length, "manifest needs", "manifests need") + ' a change</h3><p class="facts">The Upgrade Pack rewrites every one it safely can, and says why when it leaves one alone.</p>' +
    firstOf(list, "files").map(function (r) { return '<div class="change"><h3>' + esc(r.kind + (r.name ? "/" + r.name : "")) + '</h3><p class="quiet"><code>' + esc(r.file + (r.line ? ":" + r.line : "")) + "</code></p></div>"; }).join("") + showAll(list, "files") +
    gate("The Upgrade Pack does the rewriting") + '<h3 class="title sample">What that looks like</h3><p class="facts">From the example cluster.</p>' + changeHtml(sample, SHIPSHAPE_EXAMPLE.cur) + (isExample ? again() : "");
}
// The changed lines with three lines around them.
function diffHtml(a, b) {
  var rows = ShipshapeAddons.diff(a, b), near = rows.map(function (r, i) { for (var k = Math.max(0, i - 3); k <= i + 3 && k < rows.length; k++) if (rows[k][0] !== " ") return true; return false; }), html = "", gap = 0;
  function flush() { if (gap) html += '<div class="gap">' + plural(gap, "line") + " the same</div>"; gap = 0; }
  rows.forEach(function (r, i) {
    if (!near[i]) { gap++; return; }
    flush();
    html += '<div class="' + (r[0] === "+" ? "a" : r[0] === "-" ? "d" : "") + '">' + r[0] + " " + esc(r[1]) + "</div>";
  });
  flush();
  return '<div class="diff" tabindex="0" role="group" aria-label="Changes">' + html + "</div>";
}

function download() {
  var p = now.plan, out = [{ name: "plan.md", text: p.markdown }, { name: "report.md", text: markdownReport(now.result, now.cur, now.tgt) }].concat(p.files);
  var url = URL.createObjectURL(new Blob([ShipshapeAddons.zip(out.map(function (f) { return { name: "shipshape/" + f.name, text: f.text }; }))], { type: "application/zip" })), a = document.createElement("a");
  a.href = url; a.download = "shipshape-1." + now.cur + "-to-1." + now.tgt + ".zip";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
}

/* ---------- Small helpers ---------- */

function toast(text, bad) {
  var el = $("toast"); el.textContent = text; el.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast.timer); toast.timer = setTimeout(function () { el.textContent = ""; }, 5000);
}
function copy(text, button, said) {
  var was = button.textContent, no = function () { button.textContent = "Copy was blocked"; back(); }, back = function () { setTimeout(function () { button.textContent = was; }, 1800); };
  try { navigator.clipboard.writeText(text).then(function () { button.textContent = said || "Copied"; back(); }, no); } catch (e) { no(); }
}
function drawChips() {
  // A folder can hold hundreds of files, so only small sets are listed.
  $("chips").innerHTML = files.length > 12 ? '<span class="chip">' + files.length + ' files<button type="button" data-i="all" aria-label="Remove all files">×</button></span>' :
    files.map(function (f, i) { return '<span class="chip">' + esc(f.name) + '<button type="button" data-i="' + i + '" aria-label="Remove ' + esc(f.name) + '">×</button></span>'; }).join("");
}
function addFiles(list) {
  var ok = Array.prototype.filter.call(list, function (f) { return /\.(ya?ml|json|txt)$/i.test(f.name) && !/(^|\/)(\.git|node_modules)\//.test(f.webkitRelativePath || ""); }), left = ok.length;
  if (!left) { if (list.length) toast("No YAML, JSON or text files in there.", true); return; }
  if (isExample) { src.value = helm.value = ""; isExample = false; }
  ok.forEach(function (file) {
    var reader = new FileReader();
    reader.onload = function () { files.push({ name: file.webkitRelativePath || file.name, text: String(reader.result) }); done(); };
    reader.onerror = function () { toast("Could not read " + file.name + ".", true); done(); };
    reader.readAsText(file);
  });
  function done() { if (--left === 0) { files.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }); drawChips(); run(); } }
}
function loadExample() {
  src.value = EXAMPLE.src; helm.value = EXAMPLE.helm; cur.value = EXAMPLE.cur; tgt.value = EXAMPLE.tgt; platform.value = EXAMPLE.platform; files = []; isExample = true; drawChips(); run();
}

/* ---------- Wiring ---------- */

for (var v = 16; v <= MAX_VER; v++) { cur.add(new Option("v1." + v, v)); tgt.add(new Option("v1." + v, v)); }
$("checked").textContent = longDate(SHIPSHAPE_DATA.checked);
if (!("webkitdirectory" in $("folder"))) $("folderBtn").hidden = true;

var timer;
function typed() { if (isExample) { if (this === src) helm.value = helm.value === EXAMPLE.helm ? "" : helm.value; else src.value = src.value === EXAMPLE.src ? "" : src.value; } isExample = false; clearTimeout(timer); timer = setTimeout(run, 250); }
src.addEventListener("input", typed); helm.addEventListener("input", typed);
[cur, tgt, platform, clusters].forEach(function (el) { el.addEventListener("change", run); });
clusters.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 250); });
$("marks").addEventListener("click", function (e) {
  var b = e.target.closest("[data-v]"); if (!b) return;
  tgt.value = b.getAttribute("data-v"); run();
  var again = $("marks").querySelector('[data-v="' + tgt.value + '"]'); if (again) again.focus({ preventScroll: true });
});
["files", "folder"].forEach(function (id) { $(id).addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; }); });
$("chips").addEventListener("click", function (e) {
  var i = e.target.getAttribute("data-i"); if (i === null) return;
  if (i === "all") files = []; else files.splice(+i, 1);
  drawChips(); run();
});
$("btnExample").addEventListener("click", loadExample);
$("btnClear").addEventListener("click", function () { src.value = helm.value = ""; files = []; isExample = false; drawChips(); run(); src.focus(); });
$("btnReport").addEventListener("click", function () { copy(markdownReport(now.result, now.cur, now.tgt), this, "Copied as Markdown"); });
$("btnFix").addEventListener("click", function () { showSafe($("safe").hidden); });
$("btnCopyFix").addEventListener("click", function () { copy($("safeOut").value, this); });

var drop = $("drop"), depth = 0;
drop.addEventListener("dragenter", function (e) { e.preventDefault(); depth++; drop.classList.add("over"); });
drop.addEventListener("dragover", function (e) { e.preventDefault(); });
drop.addEventListener("dragleave", function () { if (--depth <= 0) { depth = 0; drop.classList.remove("over"); } });
drop.addEventListener("drop", function (e) { e.preventDefault(); depth = 0; drop.classList.remove("over"); if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

function show(which, focus) { tab = which; drawPack(); if (focus) $(which === "plan" ? "tabPlan" : "tabFiles").focus(); }
$("tabPlan").addEventListener("click", function () { show("plan"); });
$("tabFiles").addEventListener("click", function () { show("files"); });
document.querySelector(".tabs").addEventListener("keydown", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(tab === "plan" ? "files" : "plan", true); } });
$("sheet").addEventListener("click", function (e) {
  var b = e.target.closest("button"); if (!b) return;
  if (b.hasAttribute("data-copycmd")) copy(b.previousElementSibling.textContent, b);
  if (b.getAttribute("data-do") === "md") copy(now.plan.markdown, b);
  if (b.getAttribute("data-do") === "example") loadExample();
  if (b.getAttribute("data-do") === "print") window.print();
  if (b.getAttribute("data-do") === "zip") download();
});
$("sheet").addEventListener("change", function (e) {
  var key = e.target.getAttribute("data-key"); if (!key) return;
  if (e.target.checked) ticked[key] = 1; else delete ticked[key];
  e.target.closest("li").classList.toggle("done", e.target.checked);
  if (!isExample) keep("localStorage", "ss-ticks-" + now.cur + "-" + now.tgt, ticked);
});
window.addEventListener("beforeprint", function () { Array.prototype.forEach.call(document.querySelectorAll("#sheet details"), function (d) { d.open = true; }); });

// Going to checkout leaves the page, so what was pasted waits in this tab's
// own storage and is removed again on the way back.
document.addEventListener("click", function (e) {
  var all = e.target.closest("[data-all]");
  if (all) { whole[all.getAttribute("data-all")] = true; drawFindings(); drawPack(); return; }
  var buy = e.target.closest("[data-buy]");
  if (!buy) return;
  // The link that brought someone here may say where it was (via=action). That
  // goes to checkout with the name of the button, to see which places sell.
  var via = new URLSearchParams(location.search).get("via") || "", from = buy.getAttribute("href");
  if (/^[a-z0-9-]{1,30}$/.test(via) && from.slice(-via.length - 1) !== "-" + via) buy.setAttribute("href", from + "-" + via);
  if (!isExample) keep("sessionStorage", "ss-input", { src: src.value, helm: helm.value, files: files });
});
// Someone who has just paid may come back to this tab, or to this page with the
// back button, which does not load it again.
["pageshow", "focus"].forEach(function (e) {
  window.addEventListener(e, function () {
    if (!now) return;
    if (pack && !note()) { pack = order = null; run(); } // refunded, or the 12 months are over
    else if (!pack && note()) { askForPack(); if (asked.busy) drawPack(); }
  });
});

(function start() {
  var q = new URLSearchParams(location.search), minor = function (s) { var m = /^v?1\.(\d+)$/.exec(s || ""); return m && +m[1] >= 16 && +m[1] <= MAX_VER ? +m[1] : null; };
  var waiting = recall("sessionStorage", "ss-input");
  forget("sessionStorage", "ss-input");
  cur.value = minor(q.get("from")) || recall("localStorage", "ss-cur") || EXAMPLE.cur;
  tgt.value = minor(q.get("to")) || recall("localStorage", "ss-tgt") || EXAMPLE.tgt;
  platform.value = q.get("platform") || recall("localStorage", "ss-platform") || EXAMPLE.platform;
  if (!cur.value) cur.value = EXAMPLE.cur;
  if (!tgt.value) tgt.value = EXAMPLE.tgt;
  if (!platform.value) platform.value = EXAMPLE.platform;
  if (waiting && typeof waiting.src === "string") { src.value = waiting.src; helm.value = waiting.helm; files = waiting.files || []; isExample = false; drawChips(); }
  // Someone with an Upgrade Pack has seen the example.
  else if (note()) { src.value = helm.value = ""; isExample = false; }
  askForPack();
  run();
  // The page grew after the browser looked for the #pack in the address.
  if (location.hash.length > 1 && $(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView({ behavior: "instant" });
})();
})();
