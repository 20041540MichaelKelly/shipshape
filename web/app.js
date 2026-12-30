// The checker page: reads the inputs, runs the checks and draws the results.
// Everything stays in this tab. The page's Content-Security-Policy (_headers)
// has connect-src 'none', so nothing here could be sent even by mistake.
(function () {
"use strict";

var $ = function (id) { return document.getElementById(id); };
var pack = ShipshapePack.create({ parseSource: parseSource, evaluate: evaluate, label: label, looseValue: looseValue }, SHIPSHAPE_DATA);
var src = $("src"), helm = $("helm"), cur = $("cur"), tgt = $("tgt"), platform = $("platform"), clusters = $("clusters");
var EXAMPLE = { src: src.value, helm: helm.value, cur: 34, tgt: 37, platform: "eks" };
var files = [], isExample = true, tab = "plan", now = null, ticked = {}, whole = {};
var plural = pack.plural, longDate = pack.longDate;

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

// The cookie that the page after paying sets (worker/index.mjs).
function licence() {
  var l = null;
  try { l = JSON.parse(decodeURIComponent(/(?:^|; )ss-pack=([^;]+)/.exec(document.cookie)[1])); } catch (e) { /* not bought here */ }
  return l && l.exp * 1000 > Date.now() ? l : null;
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
  var found = pack.findAddons(list, resources), up = t > c;
  now = {
    cur: c, tgt: t, up: up, sources: list, open: isExample || !!licence(),
    result: evaluate(resources, c, t), whole: evaluate(resources, c, MAX_VER), addons: up ? pack.addonReport(found, c, t) : [], unknown: up ? pack.unknownCharts(list, resources) : [],
    clusters: Math.min(999, Math.max(1, Math.floor(+clusters.value) || 1))
  };
  whole = {};
  now.any = now.result.scanned > 0 || now.result.findings.length > 0 || found.length > 0;
  now.plan = up && now.any ? pack.plan(list, c, t, { platform: platform.value, today: today(), clusters: now.clusters }) : null;
  $("exTag").hidden = !isExample;
  $("clustersField").hidden = platform.value !== "eks";
  drawCost(); drawVerdict(); drawScale(); drawFindings(); drawAddons(); drawPack();
}

/* ---------- What waiting costs ---------- */

function drawCost() {
  var c = now.cur, t = now.tgt, box = $("cost"), head = "", body = "", calm = false, day = today();
  var link = function (href, text) { return ' <a href="' + esc(href) + '">' + text + "</a>"; }, eks = SHIPSHAPE_DATA.eks;
  if (platform.value === "eks") {
    var x = pack.eksCost(c, day, now.clusters), newest = Math.max.apply(null, Object.keys(eks.dates));
    if (x.state === "extended") {
      var stop = c + 1; while (pack.eksCost(stop, day, 1).state === "extended") stop++;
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
  var first = now.addons.filter(function (a) { return a.status === "move" && a.moves[0].place !== "after"; }), along = now.addons.filter(function (a) { return a.status === "move" && a.moves[0].place === "after"; });
  var none = now.addons.filter(function (a) { return a.status === "none"; }), retired = now.addons.filter(function (a) { return a.status === "retired"; });
  var broken = r.findings.filter(function (f) { return f.status === "broken"; }).map(function (f) { return f.res; }).filter(function (x, i, all) { return all.indexOf(x) === i; }).length;
  if (!now.up) { head = "Pick a release newer than v1." + now.cur; say.push("The release you are upgrading to has to come after the one your cluster runs."); }
  else if (!now.any) { head = "Nothing to check yet"; say.push(now.unknown.length ? "Shipshape has no data for " + names(some(now.unknown)) + ". Paste your manifests to see which of them stop working." : r.templated ? "These " + plural(r.templated, "resource") + " still have template values in them. Run helm template and paste its output." : "Paste manifests or your Helm releases above. Each resource needs an apiVersion and a kind."); }
  else {
    var stops = r.breaking || first.length || none.length;
    cls = stops ? "bad" : r.deprecated || retired.length ? "warn" : "good";
    head = stops ? "Not ready for v1." + t : cls === "warn" ? "Ready for v1." + t + ", with loose ends" : "Ready for v1." + t;
    if (r.breaking) say.push(r.breaking + " of " + plural(r.scanned, "resource") + (r.breaking === 1 ? " stops" : " stop") + " working on the way." + (broken ? " " + (broken === r.breaking ? "That is already true on v1." : broken + " already " + (broken === 1 ? "fails" : "fail") + " on v1.") + now.cur + "." : ""));
    else if (r.scanned) say.push(r.scanned === 1 ? "Your resource keeps working." : "All " + r.scanned + " resources keep working.");
    if (first.length) say.push(names(first.map(function (a) { return a.name; })) + (first.length === 1 ? " has" : " have") + " to be upgraded first.");
    if (none.length) say.push(names(none.map(function (a) { return a.name; })) + (none.length === 1 ? " has" : " have") + " no version for v1." + t + " yet.");
    if (along.length) say.push(names(along.map(function (a) { return a.name; })) + (along.length === 1 ? " moves" : " move") + " along with the cluster.");
    if (retired.length) say.push(names(retired.map(function (a) { return a.name; })) + " is retired and gets no more patches.");
    if (!stops && r.deprecated) say.push(plural(r.deprecated, "resource") + (r.deprecated === 1 ? " uses" : " use") + " something deprecated.");
  }
  var aside = [];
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
  now.addons.forEach(function (a) { a.moves.forEach(function (m) { if (a.status === "retired" || m.place === "after") return; var to = m.place === "none" ? stuck : movers; (to[m.hop] = to[m.hop] || []).push(a.name); }); });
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
      if (!n && !movers[v] && !stuck[v]) lines.push("<span>" + (now.any ? "Nothing here breaks" : "Nothing checked yet") + "</span>");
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
  if (!r.findings.length) list.innerHTML = "<li><p>" + (r.scanned ? "Nothing in your manifests is removed, deprecated or rejected on the way to v1." + now.tgt + "." : "Paste your manifests to see which of them stop working.") + "</p></li>";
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
    var tag = ADDON[a.status], with_ = a.status === "move" && a.moves[0].place === "after";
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
  return '<div class="gate"><h3 class="title">' + what + '</h3><p>Shipshape wrote this in your browser from what you pasted. The Pack opens it, for every cluster your company runs, for 12 months.</p><p><a class="button" href="buy/pack?from=gate" data-buy>' + esc(BUY) + '</a></p><p class="quiet">What you pasted is still here when you come back from checkout. Full refund within 14 days.</p></div>';
}

function drawPack() {
  var p = now.plan, own = licence(), sheet = $("sheet");
  $("ask").hidden = $("buyRow").hidden = !!own;
  $("packTitle").textContent = own ? "Your Upgrade Pack" : "Get your upgrade planned for you";
  $("packLede").textContent = own ? "Open until " + longDate(new Date(own.exp * 1000).toISOString().slice(0, 10)) + ". Reference " + own.ref + "."
    : "The steps in order, with the commands for your platform. The version each known add-on moves to, and when. Your manifests rewritten so they work on both sides of the upgrade. " + (isExample ? "This is the complete Pack for the example cluster." : "This is the start of yours.");
  $("tabPlan").setAttribute("aria-selected", String(tab === "plan")); $("tabFiles").setAttribute("aria-selected", String(tab === "files"));
  $("tabPlan").tabIndex = tab === "plan" ? 0 : -1; $("tabFiles").tabIndex = tab === "files" ? 0 : -1;
  sheet.setAttribute("aria-labelledby", tab === "plan" ? "tabPlan" : "tabFiles");
  if (!p) { sheet.innerHTML = "<p>" + (now.up ? "Paste your manifests or Helm releases, and the plan for your cluster is written here." : "Pick a release newer than v1." + now.cur + " to get a plan.") + "</p>"; return; }
  // Keep the legs the reader opened when only the input changed.
  var opened = Array.prototype.map.call(sheet.querySelectorAll("details.leg[open]"), function (d) { return d.id; }), drawn = sheet.querySelector("details.leg") !== null;
  sheet.innerHTML = tab === "plan" ? planHtml(p) : filesHtml(p);
  if (drawn && tab === "plan") Array.prototype.forEach.call(sheet.querySelectorAll("details.leg"), function (d) { d.open = opened.indexOf(d.id) !== -1; });
}
function tools(p) {
  if (!now.open) return "";
  return '<div class="tools row"><button type="button" class="plainbtn" data-do="zip">Download everything</button>' + (tab === "plan" ? '<button type="button" class="plainbtn" data-do="md">Copy as Markdown</button><button type="button" class="plainbtn" data-do="print">Print or save as PDF</button>' : "") + "</div>";
}
function planHtml(p) {
  var open = now.open, own = open && !isExample, saved = own ? recall("localStorage", "ss-ticks-" + p.cur + "-" + p.tgt) || {} : {};
  ticked = saved;
  var html = tools(p) + '<h3 class="title">v1.' + p.cur + " to v1." + p.tgt + " on " + (p.platform === "other" ? "your own cluster" : esc(p.platformName)) + '</h3><ul class="facts">';
  html += "<li>" + plural(p.steps, "step") + " in order" + (p.decisions.length ? ", " + plural(p.decisions.length, "decision") + " to make first" : "") + "</li>";
  html += "<li>" + plural(p.hops, "control plane upgrade") + ", " + (p.savedRollouts ? plural(p.rollouts, "node rollout") + " instead of " + p.hops : plural(p.rollouts, "node rollout")) + "</li>";
  if (p.conversion.rewritten) html += "<li>" + plural(p.conversion.rewritten, "manifest") + " rewritten</li>";
  if (p.cost && p.cost.state === "extended" && p.cost.stopsAt) html += "<li>The extended support charge of " + money(p.cost.monthly) + " a month ends at v1." + p.cost.stopsAt + "</li>";
  html += "</ul>";
  if (p.decisions.length) {
    html += '<details class="leg" id="leg-decide" open><summary>Decide first <small>' + p.decisions.length + '</small></summary><ul class="steps">' + p.decisions.map(function (d) {
      return '<li><span></span><div><p class="t">' + esc(d.title) + "</p><p>" + esc(d.text) + source(d.src) + "</p>" + (d.where || d.blocks ? '<p class="quiet">' + (d.blocks ? "Needed before v1." + d.blocks + ". " : "") + (d.where ? "<code>" + esc(d.where) + "</code>" : "") + "</p>" : "") + "</div></li>";
    }).join("") + "</ul></details>";
  }
  p.sections.forEach(function (s, i) {
    var shown = open || i === 0;
    html += '<details class="leg" id="leg-' + s.id + '"' + (i < 2 ? " open" : "") + "><summary>" + esc(s.title) + " <small>" + plural(s.steps.length, "step") + "</small></summary>" + (s.intro ? "<p>" + esc(s.intro) + "</p>" : "") + '<ul class="steps">' + s.steps.map(function (st, j) {
      if (!shown) return "<li>" + LOCK + '<div><p class="t">' + esc(st.addon ? "Move " + st.title.replace(/^Move | from .*$/g, "") + " to the version that carries it over" : st.title) + "</p></div></li>";
      var id = "s-" + s.id + "-" + j, key = stepKey(s, st), done = saved[key];
      return '<li class="' + (done ? "done" : "") + '"><input type="checkbox" id="' + id + '" data-key="' + esc(key) + '"' + (done ? " checked" : "") + '><div><label for="' + id + '"' + (st.main ? ' class="main"' : "") + ">" + esc(st.title) + "</label>" + (st.text ? "<p>" + esc(st.text) + source(st.src) + "</p>" : "") + (st.cmd ? command(st.cmd) : "") + "</div></li>";
    }).join("") + "</ul></details>";
  });
  if (p.ingress.length) {
    var ways = { yes: 0, gateway: 0, no: 0, unlisted: 0 }; p.ingress.forEach(function (r) { ways[r.how]++; });
    html += '<details class="leg" id="leg-ingress"><summary>Leaving Ingress NGINX <small>' + plural(p.ingress.length, "annotation") + "</small></summary><p>What Kubernetes' own ingress2gateway tool does with the annotations you use: " + ways.yes + " converted, " + ways.gateway + " that depend on the gateway you choose, " + (ways.no + ways.unlisted) + " that need a decision.</p>";
    if (open) html += '<div class="scroll"><table><thead><tr><th scope="col">Ingress</th><th scope="col">Annotation</th><th scope="col">Value</th><th scope="col">Moving to Gateway API</th></tr></thead><tbody>' + p.ingress.map(function (r) { return "<tr><td>" + esc(r.ingress) + "</td><td><code>" + esc(r.key) + "</code></td><td><code>" + esc(r.value) + "</code></td><td>" + esc(pack.HOW[r.how]) + "</td></tr>"; }).join("") + "</tbody></table></div>";
    html += "</details>";
  }
  if (open) html += '<p class="quiet written">Written ' + longDate(p.today) + ". Compatibility tables checked " + longDate(p.checked) + '.</p><table class="signoff"><tbody><tr><td>Cluster</td><td></td><td>Change window</td><td></td></tr><tr><td>Approved by</td><td></td><td>Date</td><td></td></tr></tbody></table>';
  else html += gate("Your plan is ready: " + plural(p.steps, "step") + (p.conversion.rewritten ? " and " + plural(p.conversion.rewritten, "rewritten manifest") : ""));
  return html;
}

function filesHtml(p) {
  var items = p.conversion.items, done = items.filter(function (i) { return i.status === "rewritten"; }), rest = items.filter(function (i) { return i.status !== "rewritten"; });
  if (!items.length) return "<p>Nothing in your manifests needs rewriting for v1." + p.tgt + ".</p>";
  var html = (done.length ? tools(p) : "") + '<h3 class="title">' + (done.length ? plural(done.length, "manifest") + " rewritten" : "Nothing here can be rewritten for you") + '</h3><p class="facts">Comments, order and quoting stay as they were. Only the lines that have to change do.</p>';
  html += firstOf(done, "files").map(function (it, i) {
    var name = esc(it.res.kind + (it.res.name ? "/" + it.res.name : "")), where = '<p class="quiet"><code>' + esc(it.res.file + ":" + it.res.line) + "</code></p>";
    if (!now.open && i > 0) return '<div class="change"><h3>' + name + "</h3>" + where + "</div>";
    var before = it.before;
    return '<div class="change"><h3>' + name + "</h3>" + where + it.versions.map(function (v) {
      var out = (it.versions.length > 1 || v.at > p.cur ? "<p>From v1." + v.at + ":</p>" : "") + (v.ask.length ? "<ul>" + v.ask.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>" : "") + diffHtml(before, v.lines);
      before = v.lines;
      return out;
    }).join("") + "</div>";
  }).join("") + showAll(done, "files");
  if (rest.length) html += '<div class="change"><h3>Not rewritten</h3><ul>' + rest.map(function (it) { return "<li><b>" + esc(it.res.kind + (it.res.name ? "/" + it.res.name : "")) + "</b>: " + esc(it.why) + "</li>"; }).join("") + "</ul></div>";
  if (!now.open && done.length > 1) html += gate("The other " + (done.length === 2 ? "manifest is" : done.length - 1 + " are") + " ready too");
  else if (!now.open && done.length) html += gate("Your plan is ready: " + plural(p.steps, "step"));
  return html;
}
// The changed lines with three lines around them.
function diffHtml(a, b) {
  var rows = ShipshapePack.diff(a, b), near = rows.map(function (r, i) { for (var k = Math.max(0, i - 3); k <= i + 3 && k < rows.length; k++) if (rows[k][0] !== " ") return true; return false; }), html = "", gap = 0;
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
  var p = now.plan, out = [{ name: "plan.md", text: pack.planMarkdown(p) }, { name: "report.md", text: markdownReport(now.result, now.cur, now.tgt) }];
  p.conversion.stages.forEach(function (s) { s.files.forEach(function (f) { out.push({ name: "apply-on-v1." + s.at + "/" + f.name, text: f.text }); }); });
  var url = URL.createObjectURL(new Blob([ShipshapePack.zip(out.map(function (f) { return { name: "shipshape/" + f.name, text: f.text }; }))], { type: "application/zip" })), a = document.createElement("a");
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
  if (b.getAttribute("data-do") === "md") copy(pack.planMarkdown(now.plan), b);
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
  if (e.target.closest("[data-buy]") && !isExample) keep("sessionStorage", "ss-input", { src: src.value, helm: helm.value, files: files });
});
// Someone who has just paid may come back to this tab, or to this page with the
// back button, which does not load it again.
["pageshow", "focus"].forEach(function (e) { window.addEventListener(e, function () { if (now && now.open !== (isExample || !!licence())) run(); }); });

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
  // Someone with a licence has seen the example.
  else if (licence()) { src.value = helm.value = ""; isExample = false; }
  run();
  // The page grew after the browser looked for the #pack in the address.
  if (location.hash.length > 1 && $(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView({ behavior: "instant" });
})();
})();
