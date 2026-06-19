/*
 * render.js — rendu lecture d'un objectif et de ses mesures.
 * Fonctions pures : elles RETOURNENT des nodes, ne touchent à aucun conteneur
 * global (c'est le contrôleur qui insère). Les éditeurs d'écriture sont des
 * habillages minces autour de GoalsUI.buildActionEditor : ici on ne décrit que
 * les CHAMPS propres à chaque action, tout le reste est mutualisé.
 */
(function (root) {
  "use strict";

  var UI = root.GoalsUI;
  var core = root.GoalsCore;
  var el = UI.el;

  /* ---- éditeur : valeur d'une métrique ---- */
  function buildMetricEditor(metric, goalRelayId, onDone) {
    return UI.buildActionEditor({
      type: "metric_value",
      goalRelayId: goalRelayId,
      invalidMsg: "Saisis une valeur numérique.",
      onDone: onDone,
      renderFields: function (panel, host) {
        var current = (metric.current === null || metric.current === undefined) ? "" : String(metric.current);
        var valInput = el("input", { class: "editor__num", type: "number", step: "any" });
        valInput.value = current;
        // Au changement de valeur : on arme la confirmation si elle diffère.
        valInput.addEventListener("change", function () {
          if (valInput.value !== "" && valInput.value !== current) host.arm(); else host.disarm();
        });
        panel.appendChild(el("div", { class: "editor__row" }, [
          el("span", { class: "editor__lbl", text: "Nouvelle valeur" }), valInput
        ]));
        return {
          getParams: function () { return { metricRelayId: metric.relayId, newValue: valInput.value }; },
          getCtx: function () { return { currentLabel: metric.currentLabel }; },
          reset: function () { valInput.value = current; }
        };
      }
    });
  }

  /* ---- éditeur : statut de l'objectif (menu déroulant) ---- */
  function buildStatusEditor(goalRelayId, currentStatusKey, onDone) {
    return UI.buildActionEditor({
      type: "status",
      goalRelayId: goalRelayId,
      wrapClass: "editor-wrap--status",
      invalidMsg: "Choisis un statut.",
      onDone: onDone,
      renderFields: function (panel, host) {
        var current = currentStatusKey || "";
        panel.appendChild(el("div", { class: "editor__lbl", text: "Statut" }));
        var sel = el("select", { class: "editor__select" });
        core.statusOptions().forEach(function (opt) {
          var o = el("option", { value: opt.key, text: opt.label });
          if (opt.key === current) o.selected = true;
          sel.appendChild(o);
        });
        // Choisir un statut différent du courant arme directement la confirmation.
        sel.addEventListener("change", function () {
          if (sel.value && sel.value !== current) host.arm(); else host.disarm();
        });
        panel.appendChild(sel);
        return {
          getParams: function () { return { statusKey: sel.value }; },
          getCtx: function () { return { fromLabel: currentStatusKey ? core.mapStatus(currentStatusKey).label : null }; },
          reset: function () { sel.value = current; }
        };
      }
    });
  }

  /* ---- éditeur : départ / cible d'une mesure (le "set up initial") ---- */
  /* Canal persisted-query (fragile) : pas de note, identifiant = ARI du metric-target. */
  function buildTargetEditor(metric, goalRelayId, onDone) {
    return UI.buildActionEditor({
      type: "metric_target",
      goalRelayId: goalRelayId,
      wrapClass: "editor-wrap--target",
      noNote: true,
      invalidMsg: "Saisis un départ et une cible numériques, différents.",
      onDone: onDone,
      renderFields: function (panel, host) {
        var curStart = (metric.start === null || metric.start === undefined) ? "" : String(metric.start);
        var curTarget = (metric.target === null || metric.target === undefined) ? "" : String(metric.target);
        var startInput = el("input", { class: "editor__num", type: "number", step: "any" });
        var targetInput = el("input", { class: "editor__num", type: "number", step: "any" });
        startInput.value = curStart;
        targetInput.value = curTarget;
        function onChange() {
          var changed = (startInput.value !== curStart) || (targetInput.value !== curTarget);
          if (changed) host.arm(); else host.disarm();
        }
        startInput.addEventListener("change", onChange);
        targetInput.addEventListener("change", onChange);
        panel.appendChild(el("div", { class: "editor__row" }, [
          el("span", { class: "editor__lbl", text: "Départ" }), startInput
        ]));
        panel.appendChild(el("div", { class: "editor__row" }, [
          el("span", { class: "editor__lbl", text: "Cible" }), targetInput
        ]));
        return {
          getParams: function () { return { metricTargetAri: metric.targetAri, startValue: startInput.value, targetValue: targetInput.value }; },
          getCtx: function () { return { startLabel: metric.startLabel, targetLabel: metric.targetLabel }; },
          reset: function () { startInput.value = curStart; targetInput.value = curTarget; }
        };
      }
    });
  }

  /* ---- rendu d'une métrique (piste + triade + éditeurs) ---- */
  function renderMetric(metric, tone, goalRelayId, onDone) {
    var fill = el("div", { class: "track__fill bg-" + tone });
    fill.style.width = (metric.barPct === null ? 0 : Math.round(metric.barPct)) + "%";
    var track = el("div", { class: "track" }, [fill]);

    var triad = el("div", { class: "triad" }, [
      el("div", { class: "triad__cell" }, [
        el("span", { class: "triad__lbl", text: "départ" }),
        el("span", { class: "triad__val", text: metric.startLabel })
      ]),
      el("div", { class: "triad__cell triad__cell--now" }, [
        el("span", { class: "triad__lbl", text: "actuel" }),
        el("span", { class: "triad__val t-" + tone, text: metric.currentLabel })
      ]),
      el("div", { class: "triad__cell triad__cell--end" }, [
        el("span", { class: "triad__lbl", text: "cible" }),
        el("span", { class: "triad__val", text: metric.targetLabel })
      ])
    ]);
    var wrap = el("div", {}, [track, triad]);
    if (goalRelayId && metric.relayId) wrap.appendChild(buildMetricEditor(metric, goalRelayId, onDone));
    if (goalRelayId && metric.targetAri) wrap.appendChild(buildTargetEditor(metric, goalRelayId, onDone));
    return wrap;
  }

  /* ---- rendu d'une mesure de succès ---- */
  function renderMeasure(sm, goalRelayId, onDone) {
    var tone = sm.status.tone;
    var head = el("div", { class: "sm__head" }, [
      el("span", { class: "sm__status-dot bg-" + tone }),
      el("span", { class: "sm__name", text: sm.name })
    ]);
    var children = [head];
    if (sm.metrics && sm.metrics.length) {
      sm.metrics.forEach(function (m) { children.push(renderMetric(m, tone, goalRelayId, onDone)); });
    } else if (sm.progressPct !== null && sm.progressPct !== undefined) {
      var fill = el("div", { class: "track__fill bg-" + tone });
      fill.style.width = Math.round(sm.progressPct) + "%";
      children.push(el("div", { class: "track" }, [fill]));
    }
    return el("div", { class: "sm" }, children);
  }

  /* ---- rendu d'un objectif ---- */
  function renderGoal(g, onDone) {
    var tone = g.status.tone;
    var p = UI.pct(g.progressPct);

    var head = el("div", { class: "goal__head" }, [
      el("span", { class: "goal__name", text: g.name }),
      p !== null
        ? el("span", { class: "goal__pct" }, [document.createTextNode(String(p)), el("small", { text: "%" })])
        : null
    ]);

    var meta = el("div", { class: "goal__meta" }, [
      el("span", { class: "tag t-" + tone }, [
        el("span", { class: "dot bg-" + tone }),
        document.createTextNode(g.status.label)
      ]),
      el("span", { class: "goal__key", text: g.key || "" }),
      g.dateLabel ? el("span", { class: "goal__date", text: "cible " + g.dateLabel }) : null
    ]);

    var measures = g.successMeasures && g.successMeasures.length
      ? g.successMeasures
      : (g.directMetrics && g.directMetrics.length
          ? [{ name: "Mesure", status: g.status, progressPct: g.progressPct, metrics: g.directMetrics }]
          : []);

    var body = [head, meta];
    if (g.relayId) body.push(buildStatusEditor(g.relayId, g.status.value, onDone));
    if (measures.length) {
      var smList = el("div", { class: "sm-list" });
      measures.forEach(function (sm) { smList.appendChild(renderMeasure(sm, g.relayId, onDone)); });
      body.push(smList);
    } else {
      body.push(el("div", { class: "triad__lbl", text: "Aucune mesure de succès attachée" }));
    }

    return el("div", { class: "goal" }, [
      el("div", { class: "goal__rail bg-" + tone }),
      el("div", { class: "goal__body" }, body)
    ]);
  }

  function renderCardError(key, message) {
    return el("div", { class: "card-error" }, [
      el("div", { class: "k", text: key }),
      el("div", { class: "m", text: message })
    ]);
  }

  /* ---- boîte d'état pleine largeur (retourne un node, n'insère pas) ---- */
  function buildStateBox(title, text, actions) {
    var box = el("div", { class: "state" }, [
      el("h3", { text: title }),
      el("p", { text: text })
    ]);
    (actions || []).forEach(function (a) { box.appendChild(a); });
    return box;
  }

  var api = {
    renderGoal: renderGoal,
    renderMeasure: renderMeasure,
    renderMetric: renderMetric,
    renderCardError: renderCardError,
    buildStateBox: buildStateBox
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.GoalsRender = api;
})(typeof window !== "undefined" ? window : this);
