/*
 * core.js — logique pure, sans DOM ni réseau, donc testable hors navigateur.
 * Chargé par popup.html (expose window.GoalsCore) et par selftest.js (module.exports).
 */
(function (root) {
  "use strict";

  // Source de vérité : 7 statuts canoniques d'un Goal Atlassian.
  // phase + score sont les valeurs RÉELLES capturées sur createGoalUpdate
  // (e-tf1.atlassian.net, goal ETF1-414). Les 3 santés vivent sous la phase
  // in_progress et se distinguent par le score 70/50/30 (grille à pas de 20).
  // Le cycle de vie se pilote par la phase, score à null.
  // Libellés = ceux affichés dans l'UI Atlassian de l'instance (capture écran).
  // Ordre = ordre exact du menu déroulant Atlassian.
  var STATUSES = [
    { key: "pending",   label: "En attente",        tone: "idle", phase: "pending",     score: null },
    { key: "on_track",  label: "Sur la bonne voie", tone: "on",   phase: "in_progress", score: 70 },
    { key: "at_risk",   label: "À risque",          tone: "risk", phase: "in_progress", score: 50 },
    { key: "off_track", label: "Compromis",         tone: "off",  phase: "in_progress", score: 30 },
    { key: "done",      label: "Terminé",           tone: "done", phase: "done",        score: null },
    { key: "paused",    label: "Interrompu",        tone: "idle", phase: "paused",      score: null },
    { key: "cancelled", label: "Annulé",            tone: "idle", phase: "cancelled",   score: null }
  ];

  // Index par clé canonique, + alias des libellés que l'API peut renvoyer en lecture.
  var BY_KEY = {};
  STATUSES.forEach(function (s) { BY_KEY[s.key] = s; });
  var ALIASES = {
    on_track: "on_track", "on track": "on_track",
    at_risk: "at_risk", "at risk": "at_risk",
    off_track: "off_track", "off track": "off_track",
    pending: "pending", not_started: "pending", "not started": "pending",
    paused: "paused",
    cancelled: "cancelled", canceled: "cancelled",
    done: "done", achieved: "done", completed: "done", complete: "done"
  };

  function mapStatus(value) {
    var raw = String(value || "").toLowerCase().trim();
    var key = ALIASES[raw] || (BY_KEY[raw] ? raw : null);
    if (key) {
      var s = BY_KEY[key];
      return { value: key, label: s.label, tone: s.tone };
    }
    return { value: raw, label: value || "Statut inconnu", tone: "idle" };
  }

  // Lecture : retrouve le statut canonique depuis la paire (phase, score) brute.
  // C'est l'inverse exact de ce qu'on poste. Si la phase est in_progress,
  // le score tranche entre les 3 santés (au plus proche, par sécurité).
  function statusFromState(phase, score) {
    var p = String(phase || "").toLowerCase().trim();
    if (p === "in_progress") {
      var n = num(score);
      if (n === null) return mapStatus("at_risk"); // in_progress sans score : défaut prudent
      // au plus proche parmi 70/50/30, sans extrapoler hors grille
      var best = null, bestD = Infinity;
      ["on_track", "at_risk", "off_track"].forEach(function (k) {
        var d = Math.abs(BY_KEY[k].score - n);
        if (d < bestD) { bestD = d; best = k; }
      });
      return mapStatus(best);
    }
    var hit = STATUSES.filter(function (s) { return s.phase === p; })[0];
    return hit ? mapStatus(hit.key) : mapStatus(phase);
  }

  // Liste pour l'UI : les statuts proposables dans le sélecteur.
  function statusOptions() {
    return STATUSES.map(function (s) {
      return { key: s.key, label: s.label, tone: s.tone, phase: s.phase, score: s.score };
    });
  }

  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  // percentage Atlassian : parfois 0..1, parfois 0..100. On normalise en 0..100.
  function normPct(p) {
    var n = num(p);
    if (n === null) return null;
    if (n >= 0 && n <= 1) return n * 100;
    return n;
  }

  function fmtNum(n) {
    return Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  }

  function formatValue(v, metric) {
    var n = num(v);
    if (n === null) return "n/d";
    var hint = ((metric && metric.type) || "") + " " + ((metric && metric.subType) || "");
    if (/percent|pourcent/i.test(hint)) return fmtNum(n) + " %";
    if (/currency|monet|euro/i.test(hint)) return fmtNum(n) + " €";
    return fmtNum(n);
  }

  // Position de la valeur courante sur la piste départ -> cible, en 0..100.
  function computeProgress(mt) {
    var start = num(mt && mt.startValue);
    var target = num(mt && mt.targetValue);
    var current = num(mt && mt.snapshotValue && mt.snapshotValue.value);
    if (start !== null && target !== null && current !== null && target !== start) {
      var p = (current - start) / (target - start);
      return Math.max(0, Math.min(1, p)) * 100;
    }
    return null;
  }

  function edges(conn) {
    if (!conn || !Array.isArray(conn.edges)) return [];
    return conn.edges.map(function (e) { return e && e.node; }).filter(Boolean);
  }

  function toMetric(mt) {
    var metric = mt && mt.metric ? mt.metric : {};
    return {
      relayId: (mt && mt.id) || null,
      targetAri: (mt && mt.ari) || null,
      name: metric.name || "Mesure",
      type: metric.type || null,
      subType: metric.subType || null,
      start: mt && mt.startValue,
      target: mt && mt.targetValue,
      current: mt && mt.snapshotValue ? mt.snapshotValue.value : null,
      startLabel: formatValue(mt && mt.startValue, metric),
      currentLabel: formatValue(mt && mt.snapshotValue ? mt.snapshotValue.value : null, metric),
      targetLabel: formatValue(mt && mt.targetValue, metric),
      barPct: computeProgress(mt)
    };
  }

  function dateLabel(goal) {
    if (goal && goal.dueDate && goal.dueDate.label) return goal.dueDate.label;
    if (goal && goal.targetDate) return goal.targetDate;
    return null;
  }

  // Transforme la réponse GraphQL brute en structure simple pour le rendu.
  function normalizeGoal(graphqlJson) {
    var goal = graphqlJson && graphqlJson.data && graphqlJson.data.goal;
    if (!goal) return null;
    var sms = edges(goal.successMeasures).map(function (sm) {
      var st = mapStatus(sm.state && sm.state.value);
      return {
        key: sm.key || null,
        name: sm.name || "Mesure de succès",
        archived: !!sm.archived,
        status: st,
        progressPct: normPct(sm.progress && sm.progress.percentage),
        metrics: edges(sm.metricTargets).map(toMetric)
      };
    }).filter(function (sm) { return !sm.archived; });

    return {
      relayId: goal.id || null,
      key: goal.key || null,
      name: goal.name || "Objectif",
      status: mapStatus(goal.state && goal.state.value),
      progressPct: normPct(goal.progress && goal.progress.percentage),
      dateLabel: dateLabel(goal),
      directMetrics: edges(goal.metricTargets).map(toMetric),
      successMeasures: sms
    };
  }


  // Construit le summary au format Atlassian Document Format à partir d'une note.
  function adf(note) {
    var text = String(note || "").trim();
    var para = text
      ? { type: "paragraph", content: [{ type: "text", text: text }] }
      : { type: "paragraph" };
    return { version: 1, type: "doc", content: [para] };
  }

  // Input de createGoalUpdate pour mettre à jour une valeur de métrique + note.
  // Volontairement minimal : ne touche ni au score (statut) ni à la date.
  function buildUpdateInput(goalRelayId, metricRelayId, newValue, note) {
    var input = { goalId: goalRelayId, summary: JSON.stringify(adf(note)) };
    var n = num(newValue);
    if (metricRelayId && n !== null) {
      input.metricUpdate = [{ targetId: metricRelayId, newValue: n }];
    }
    return input;
  }

  // Input de createGoalUpdate pour changer le STATUT seul.
  // Pas de metricUpdate : statut et valeur sont deux gestes séparés.
  // statusKey doit être une clé canonique connue (cf. STATUSES) ; sinon null.
  function buildStatusInput(goalRelayId, statusKey, note) {
    var s = BY_KEY[String(statusKey || "").toLowerCase().trim()];
    if (!s) return null; // on refuse d'écrire un statut qu'on n'a pas vérifié
    return {
      goalId: goalRelayId,
      summary: JSON.stringify(adf(note)),
      phase: s.phase,
      score: s.score // null pour les phases de cycle de vie, nombre pour les santés
    };
  }

  /*
   * Registre d'actions d'écriture. UNE action sait : (build) valider/produire son
   * payload, (message) l'emballer pour le bon canal runtime, (describe) se résumer
   * pour le récap. Ajouter une écriture = une entrée ici, sans toucher l'UI :
   * l'éditeur générique consomme ce registre par clé et route via message().
   *
   * build(goalRelayId, params)   -> payload | null   (null = invalide, on n'envoie pas)
   * message(goalRelayId, params) -> { type, ... } | null  (objet prêt pour sendMessage)
   * describe(params, ctx)        -> string           (récap "avant -> après")
   *
   * Deux canaux : POST_UPDATE (createGoalUpdate, townsquare robuste) pour la valeur
   * et le statut ; POST_EDIT_TARGET (persisted-query fragile) pour départ/cible.
   */
  var ACTIONS = {
    metric_value: {
      label: "Mettre à jour la valeur",
      // params: { metricRelayId, newValue, note }
      build: function (goalRelayId, params) {
        params = params || {};
        if (num(params.newValue) === null) return null; // valeur requise
        return buildUpdateInput(goalRelayId, params.metricRelayId, params.newValue, params.note);
      },
      message: function (goalRelayId, params) {
        var input = this.build(goalRelayId, params);
        return input ? { type: "POST_UPDATE", input: input } : null;
      },
      describe: function (params, ctx) {
        params = params || {}; ctx = ctx || {};
        var from = ctx.currentLabel == null ? "n/d" : ctx.currentLabel;
        return "Valeur : " + from + "  →  " + params.newValue + (params.note ? "   (+ note)" : "");
      }
    },
    status: {
      label: "Changer le statut",
      // params: { statusKey, note }
      build: function (goalRelayId, params) {
        params = params || {};
        return buildStatusInput(goalRelayId, params.statusKey, params.note); // null si statut inconnu
      },
      message: function (goalRelayId, params) {
        var input = this.build(goalRelayId, params);
        return input ? { type: "POST_UPDATE", input: input } : null;
      },
      describe: function (params, ctx) {
        params = params || {}; ctx = ctx || {};
        var from = ctx.fromLabel || "—";
        var to = mapStatus(params.statusKey).label;
        return "Statut : " + from + "  →  " + to + (params.note ? "   (+ note)" : "");
      }
    },
    metric_target: {
      label: "Régler départ / cible",
      // params: { metricTargetAri, startValue, targetValue }
      // Canal persisted-query : pas de note, pas de createGoalUpdate.
      build: function (goalRelayId, params) {
        params = params || {};
        var s = num(params.startValue), t = num(params.targetValue);
        if (!params.metricTargetAri) return null; // ARI complet requis
        if (s === null || t === null) return null; // les deux bornes requises
        if (s === t) return null;                  // départ == cible : progression indéfinie
        return { metricTargetAri: params.metricTargetAri, startValue: s, targetValue: t };
      },
      message: function (goalRelayId, params) {
        var p = this.build(goalRelayId, params);
        return p ? { type: "POST_EDIT_TARGET", metricTargetAri: p.metricTargetAri, startValue: p.startValue, targetValue: p.targetValue } : null;
      },
      describe: function (params, ctx) {
        params = params || {}; ctx = ctx || {};
        var sFrom = ctx.startLabel == null ? "n/d" : ctx.startLabel;
        var tFrom = ctx.targetLabel == null ? "n/d" : ctx.targetLabel;
        return "Départ : " + sFrom + " → " + params.startValue + "    ·    Cible : " + tFrom + " → " + params.targetValue;
      }
    }
  };

  function hasAction(type) { return !!ACTIONS[type]; }
  function actionLabel(type) { return ACTIONS[type] ? ACTIONS[type].label : type; }
  function buildAction(type, goalRelayId, params) {
    var a = ACTIONS[type];
    return a ? a.build(goalRelayId, params) : null;
  }
  function buildActionMessage(type, goalRelayId, params) {
    var a = ACTIONS[type];
    return a ? a.message(goalRelayId, params) : null;
  }
  function describeAction(type, params, ctx) {
    var a = ACTIONS[type];
    return a ? a.describe(params, ctx) : "";
  }

  var api = {
    mapStatus: mapStatus,
    statusFromState: statusFromState,
    statusOptions: statusOptions,
    formatValue: formatValue,
    computeProgress: computeProgress,
    normPct: normPct,
    normalizeGoal: normalizeGoal,
    adf: adf,
    buildUpdateInput: buildUpdateInput,
    buildStatusInput: buildStatusInput,
    hasAction: hasAction,
    actionLabel: actionLabel,
    buildAction: buildAction,
    buildActionMessage: buildActionMessage,
    describeAction: describeAction,
    STATUSES: STATUSES
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.GoalsCore = api;
})(typeof window !== "undefined" ? window : this);
