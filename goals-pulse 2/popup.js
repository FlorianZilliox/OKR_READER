/*
 * popup.js — contrôleur. Orchestration seule : charge les objectifs suivis,
 * insère le rendu (GoalsRender) dans le conteneur, gère la config et les états.
 * Primitives DOM -> GoalsUI ; logique data -> GoalsCore ; rendu -> GoalsRender ;
 * réglages -> GoalsConfig.
 */
"use strict";

var CFG = window.GoalsConfig;
var core = window.GoalsCore;
var UI = window.GoalsUI;
var R = window.GoalsRender;
var el = UI.el;
var clear = UI.clear;

var content = document.getElementById("content");
var footFresh = document.getElementById("foot-fresh");
var footSrc = document.getElementById("foot-src");
var pulse = document.getElementById("pulse");

var TONE_SEVERITY = { off: 4, risk: 3, idle: 2, on: 1, done: 1 };

/* ---------- clés suivies ---------- */
function parseKey(line) {
  var s = String(line || "").trim();
  if (!s) return null;
  var m = s.match(/\/goal\/([A-Za-z0-9][A-Za-z0-9_-]*)/i);
  if (m) return m[1].toUpperCase();
  var m2 = s.match(/[A-Za-z][A-Za-z0-9]*-\d+/);
  if (m2) return m2[0].toUpperCase();
  return s.toUpperCase();
}
function loadKeys() {
  return chrome.storage.local.get({ keys: CFG.DEFAULT_KEYS }).then(function (r) {
    return Array.isArray(r.keys) && r.keys.length ? r.keys : CFG.DEFAULT_KEYS;
  });
}
function saveKeys(arr) { return chrome.storage.local.set({ keys: arr }); }

/* ---------- pied + pulse ---------- */
function setFooter(source) {
  footFresh.textContent = "Actualisé à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (source === "service_worker") {
    footSrc.textContent = "via service worker"; footSrc.classList.remove("hidden");
  } else if (source === "page_tab") {
    footSrc.textContent = "via onglet Atlassian"; footSrc.classList.remove("hidden");
  } else { footSrc.classList.add("hidden"); }
}
function setPulse(goals) {
  var worst = "on";
  goals.forEach(function (g) {
    if ((TONE_SEVERITY[g.status.tone] || 0) > (TONE_SEVERITY[worst] || 0)) worst = g.status.tone;
  });
  pulse.className = "top__pulse bg-" + worst;
}

/* ---------- chargement ---------- */
function showSkeletons(n) {
  clear(content);
  var list = el("div", { class: "list" });
  for (var i = 0; i < n; i++) list.appendChild(el("div", { class: "skel" }));
  content.appendChild(list);
}
function fetchGoal(key) {
  return chrome.runtime.sendMessage({ type: "FETCH_GOAL", key: key }).then(function (resp) {
    return { key: key, resp: resp };
  });
}
function openHomeTab() { chrome.tabs.create({ url: CFG.HOME_URL }); }

function renderGlobalError(globalErr) {
  var openBtn = el("button", { class: "btn btn--primary", text: "Ouvrir Atlassian Home" });
  openBtn.addEventListener("click", openHomeTab);
  var retryBtn = el("button", { class: "linkish", text: "Réessayer" });
  retryBtn.addEventListener("click", load);
  var title = globalErr.kind === "no_tab" ? "Session à emprunter" : "Session Atlassian requise";
  var box = R.buildStateBox(title, globalErr.message + " Puis réessaie.", [openBtn, el("div", { style: "height:10px" }), retryBtn]);
  clear(content);
  content.appendChild(box);
  setFooter(null);
}

var loading = false;
var reloadPending = false;
function load() {
  if (loading) { reloadPending = true; return; } // un seul chargement à la fois : la rafale est coalescée
  loading = true;
  footSrc.classList.add("hidden");
  loadKeys().then(function (keys) {
    showSkeletons(keys.length);
    footFresh.textContent = "Chargement…";
    return Promise.all(keys.map(fetchGoal)).then(function (results) {
      var anyOk = results.some(function (r) { return r.resp && r.resp.ok; });
      if (!anyOk) {
        for (var i = 0; i < results.length; i++) {
          var e = results[i].resp && results[i].resp.error;
          if (e && (e.kind === "session" || e.kind === "no_tab")) { renderGlobalError(e); return; }
        }
      }
      var list = el("div", { class: "list" });
      var goals = [];
      var source = null;
      results.forEach(function (r) {
        if (r.resp && r.resp.ok) {
          var g = core.normalizeGoal(r.resp.json);
          if (g) { goals.push(g); list.appendChild(R.renderGoal(g, load)); source = source || r.resp.source; }
          else list.appendChild(R.renderCardError(r.key, "Réponse sans objectif exploitable."));
        } else {
          var msg = (r.resp && r.resp.error && r.resp.error.message) || "Échec de récupération.";
          list.appendChild(R.renderCardError(r.key, msg));
        }
      });
      clear(content);
      content.appendChild(list);
      setFooter(source);
      setPulse(goals);
    });
  }).catch(function () {
    // Échec dur (ex. service worker indisponible sous charge) : pas de squelettes figés.
    var retry = el("button", { class: "linkish", text: "Réessayer" });
    retry.addEventListener("click", load);
    clear(content);
    content.appendChild(R.buildStateBox("Chargement interrompu", "La récupération a échoué.", [retry]));
    footFresh.textContent = "Échec du chargement";
  }).then(function () {
    loading = false;
    if (reloadPending) { reloadPending = false; load(); } // un seul rattrapage après la rafale
  });
}

/* ---------- configuration ---------- */
var config = document.getElementById("config");
var keysArea = document.getElementById("keys");
function openConfig() {
  loadKeys().then(function (keys) {
    keysArea.value = keys.join("\n");
    config.classList.remove("hidden");
    keysArea.focus();
  });
}
function closeConfig() { config.classList.add("hidden"); }
function saveConfig() {
  var keys = keysArea.value.split("\n").map(parseKey).filter(Boolean);
  if (!keys.length) keys = CFG.DEFAULT_KEYS.slice();
  saveKeys(keys).then(function () { closeConfig(); load(); });
}

/* ---------- événements ---------- */
document.getElementById("btn-refresh").addEventListener("click", load);
document.getElementById("btn-config").addEventListener("click", function () {
  if (config.classList.contains("hidden")) openConfig(); else closeConfig();
});
document.getElementById("btn-save").addEventListener("click", saveConfig);
document.getElementById("btn-cancel").addEventListener("click", closeConfig);

load();
