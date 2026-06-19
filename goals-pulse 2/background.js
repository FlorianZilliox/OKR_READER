/*
 * background.js — couche réseau (lecture + écriture).
 * Deux canaux, un seul transport paramétré (URL + en-têtes) avec repli par onglet :
 *   - townsquare (query texte) : lecture, valeur courante, statut. ROBUSTE.
 *   - persisted-query (hash) : édition départ/cible uniquement. FRAGILE (cf config).
 * Tentative directe depuis le service worker (si cookie SameSite=None), sinon
 * injection dans un onglet Atlassian Home ouvert (first-party, évite le préflight).
 */
"use strict";

importScripts("config.js"); // expose self.GoalsConfig (source unique d'instance)
var SITE_ID = self.GoalsConfig.SITE_ID;
var GQL = self.GoalsConfig.GQL_ENDPOINT;
var HOME_MATCH = self.GoalsConfig.HOME_MATCH;

var READ_QUERY = [
  "query GoalsPulseRead($key: String!) {",
  "  goal: goalByKey(key: $key) {",
  "    id key name",
  "    state { value score }",
  "    progress { percentage type }",
  "    dueDate { label }",
  "    targetDate",
  "    metricTargets { edges { node {",
  "      id ari startValue targetValue snapshotValue { value }",
  "      metric { name type subType }",
  "    } } }",
  "    successMeasures(first: 50) { edges { node {",
  "      key name archived",
  "      state { value score }",
  "      progress { percentage }",
  "      metricTargets { edges { node {",
  "        id ari startValue targetValue snapshotValue { value }",
  "        metric { name type subType }",
  "      } } }",
  "    } } }",
  "  }",
  "}"
].join("\n");

var UPDATE_MUTATION = [
  "mutation GoalsPulseUpdate($input: createGoalUpdateInput!) {",
  "  createGoalUpdate(input: $input) {",
  "    update {",
  "      id creationDate",
  "      goal { id key state { value } }",
  "    }",
  "  }",
  "}"
].join("\n");

function body(query, variables) {
  return JSON.stringify({ query: query, variables: variables });
}

// En-têtes du canal townsquare (query texte, robuste).
var TS_HEADERS = { "content-type": "application/json", "atl-client-name": "townsquare-frontend" };

// Canal persisted-query (édition départ/cible, fragile). URL + en-têtes depuis config.
var ET = self.GoalsConfig.EDIT_TARGET;
var PQ_URL = ET.PQ_BASE + ET.PQ_HASH + "?operation=" + ET.OP_NAME;
var PQ_HEADERS = {
  "content-type": "application/json",
  "accept": "application/graphql-response+json, application/json, multipart/mixed;deferSpec=20220824",
  "atl-client-name": "atlassian-frontend-monorepo",
  "x-query-context": ET.QUERY_CONTEXT,
  "x-experimentalapi": ET.EXPERIMENTAL_API,
  "x-request-fallback-to-post-reason": "mutation"
};

// POST depuis le service worker (cross-site : dépend de SameSite du cookie).
function swPostTo(url, headers, bodyString) {
  return fetch(url, { method: "POST", credentials: "include", headers: headers, body: bodyString })
    .then(function (res) { return res.text().then(function (t) { return { ok: res.ok, status: res.status, text: t }; }); })
    .catch(function (e) { return { ok: false, status: 0, text: String(e) }; });
}

// POST injecté dans la page Atlassian (first-party garanti). Autonome : tout passe
// en arguments (url, en-têtes, corps), aucune capture de portée.
function postInPage(url, headers, bodyString) {
  return fetch(url, { method: "POST", credentials: "include", headers: headers, body: bodyString })
    .then(function (res) { return res.text().then(function (t) { return { ok: res.ok, status: res.status, text: t }; }); })
    .catch(function (e) { return { ok: false, status: 0, text: String(e) }; });
}

function parse(text) { try { return JSON.parse(text); } catch (e) { return null; } }
function isLogin(text) { return /^\s*</.test(text || ""); }

// La réponse a-t-elle bien atteint l'API GraphQL authentifiée ?
function reachedApi(res) {
  if (!res) return false;
  if (res.status === 401 || res.status === 403) return false;
  if (isLogin(res.text)) return false;
  var j = parse(res.text);
  return !!(j && (j.data !== undefined || j.errors !== undefined));
}

function findAtlassianTab() {
  return chrome.tabs.query({ url: HOME_MATCH }).then(function (tabs) {
    return tabs && tabs.length ? tabs[0] : null;
  });
}

function injectPost(tabId, url, headers, bodyString) {
  return chrome.scripting.executeScript({ target: { tabId: tabId }, func: postInPage, args: [url, headers, bodyString] })
    .then(function (out) { return out && out[0] ? out[0].result : null; })
    .catch(function () { return null; });
}

// Transport commun paramétré par URL + en-têtes : direct, puis onglet.
// Renvoie { source, json } ou { error }.
function transport(url, headers, bodyString) {
  return swPostTo(url, headers, bodyString).then(function (direct) {
    if (reachedApi(direct)) return { source: "service_worker", json: parse(direct.text) };
    return findAtlassianTab().then(function (tab) {
      if (!tab) {
        if (direct.status === 401 || direct.status === 403 || isLogin(direct.text)) {
          return { error: { kind: "session", message: "Session Atlassian requise ou expirée." } };
        }
        return { error: { kind: "no_tab", message: "Ouvre un onglet Atlassian Home pour emprunter ta session." } };
      }
      return injectPost(tab.id, url, headers, bodyString).then(function (viaTab) {
        if (reachedApi(viaTab)) return { source: "page_tab", json: parse(viaTab.text) };
        return { error: { kind: "session", message: "Session non active dans l'onglet Atlassian." } };
      });
    });
  });
}

function gqlError(json) {
  if (json && json.errors && json.errors.length) return json.errors[0].message || "Erreur GraphQL.";
  return null;
}

function handleFetch(key) {
  return transport(GQL, TS_HEADERS, body(READ_QUERY, { key: key })).then(function (r) {
    if (r.error) return { ok: false, source: r.error.kind === "no_tab" ? "none" : "service_worker", error: r.error };
    var err = gqlError(r.json);
    if (err) return { ok: false, source: r.source, error: { kind: "graphql", message: err } };
    if (!r.json.data || r.json.data.goal === null) {
      return { ok: false, source: r.source, error: { kind: "notfound", message: "Objectif introuvable ou accès refusé." } };
    }
    return { ok: true, source: r.source, json: r.json };
  });
}

function handleUpdate(input) {
  return transport(GQL, TS_HEADERS, body(UPDATE_MUTATION, { input: input })).then(function (r) {
    if (r.error) return { ok: false, error: r.error };
    var err = gqlError(r.json);
    if (err) {
      var kind = /permission|access|forbidden|denied/i.test(err) ? "permission" : "graphql";
      return { ok: false, error: { kind: kind, message: err } };
    }
    var up = r.json.data && r.json.data.createGoalUpdate && r.json.data.createGoalUpdate.update;
    if (!up) return { ok: false, error: { kind: "graphql", message: "Réponse inattendue du serveur." } };
    return { ok: true, source: r.source, update: up };
  });
}

// Édition départ/cible d'une mesure (canal persisted-query fragile). L'identifiant
// est l'ARI COMPLET du metric-target, pas le Relay id. Pas de "query" dans le corps :
// le serveur résout l'opération par le hash de l'URL. Si Atlassian a renuméroté ce
// hash, on reçoit "PersistedQueryNotFound" -> erreur isolée et message clair.
function handleEditTarget(metricTargetAri, startValue, targetValue) {
  var payload = JSON.stringify({
    operationName: ET.OP_NAME,
    variables: {
      metricTargetId: metricTargetAri,
      startValue: startValue,
      targetValue: targetValue,
      metricTargetPeriods: null
    }
  });
  return transport(PQ_URL, PQ_HEADERS, payload).then(function (r) {
    if (r.error) return { ok: false, error: r.error };
    var err = gqlError(r.json);
    if (err) {
      if (/persisted\s*query|persistedquery/i.test(err)) {
        return { ok: false, error: { kind: "pq_stale", message: "Édition départ/cible indisponible : la référence interne d'Atlassian a changé. Hash à rafraîchir dans config.js (EDIT_TARGET.PQ_HASH)." } };
      }
      var kind = /permission|access|forbidden|denied/i.test(err) ? "permission" : "graphql";
      return { ok: false, error: { kind: kind, message: err } };
    }
    // La forme exacte de data n'est pas connue (non capturée) : absence d'erreur = succès.
    return { ok: true, source: r.source };
  });
}

// Ouverture de la page pleine au clic sur l'icône.
var APP_URL = chrome.runtime.getURL("app.html");
chrome.action.onClicked.addListener(function () {
  chrome.tabs.query({ url: APP_URL }).then(function (tabs) {
    if (tabs && tabs.length) {
      chrome.tabs.update(tabs[0].id, { active: true });
      if (tabs[0].windowId !== undefined) chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
      chrome.tabs.create({ url: APP_URL });
    }
  });
});

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg) return;
  if (msg.type === "FETCH_GOAL" && typeof msg.key === "string") {
    handleFetch(msg.key).then(sendResponse).catch(function (e) {
      sendResponse({ ok: false, source: "none", error: { kind: "network", message: String(e) } });
    });
    return true;
  }
  if (msg.type === "POST_UPDATE" && msg.input) {
    handleUpdate(msg.input).then(sendResponse).catch(function (e) {
      sendResponse({ ok: false, error: { kind: "network", message: String(e) } });
    });
    return true;
  }
  if (msg.type === "POST_EDIT_TARGET" && msg.metricTargetAri) {
    handleEditTarget(msg.metricTargetAri, msg.startValue, msg.targetValue).then(sendResponse).catch(function (e) {
      sendResponse({ ok: false, error: { kind: "network", message: String(e) } });
    });
    return true;
  }
});
