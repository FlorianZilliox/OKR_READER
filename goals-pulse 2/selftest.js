/* selftest.js — vérifie la transformation des données hors navigateur (node selftest.js). */
var core = require("./core.js");
var assert = require("assert");

/* Fixture calée sur la forme réelle de la réponse Atlassian. Réservée aux tests :
   plus aucune donnée fictive dans le code de production depuis le retrait du mode démo. */
var DEMO_DATA = {
  data: {
    goal: {
      key: "ETF1-414",
      name: "Augmenter l'engagement sur le player vidéo",
      state: { value: "at_risk" },
      progress: { percentage: 58, type: "metric" },
      dueDate: { label: "31 déc. 2026" },
      targetDate: "2026-12-31",
      metricTargets: { edges: [] },
      successMeasures: {
        edges: [
          { node: {
            key: "ETF1-415", name: "Temps de visionnage moyen par session",
            archived: false, state: { value: "on_track" },
            progress: { percentage: 72 },
            metricTargets: { edges: [ { node: {
              startValue: "4.2", targetValue: "8", snapshotValue: { value: "6.9" },
              metric: { name: "Minutes / session", type: "NUMBER", subType: null }
            } } ] }
          } },
          { node: {
            key: "ETF1-416", name: "Taux de complétion des contenus",
            archived: false, state: { value: "at_risk" },
            progress: { percentage: 45 },
            metricTargets: { edges: [ { node: {
              startValue: "38", targetValue: "60", snapshotValue: { value: "47" },
              metric: { name: "Complétion", type: "PERCENTAGE", subType: "PERCENTAGE" }
            } } ] }
          } },
          { node: {
            key: "ETF1-417", name: "Réduction du taux d'abandon au démarrage",
            archived: false, state: { value: "off_track" },
            progress: { percentage: 20 },
            metricTargets: { edges: [ { node: {
              startValue: "22", targetValue: "10", snapshotValue: { value: "19" },
              metric: { name: "Abandon au play", type: "PERCENTAGE", subType: "PERCENTAGE" }
            } } ] }
          } }
        ]
      }
    }
  }
};

var fails = 0;
function check(label, cond) {
  if (cond) { console.log("  ok   " + label); }
  else { console.log("  FAIL " + label); fails++; }
}

console.log("1. mapStatus (libellés = capture UI e-tf1)");
check("on_track -> tone on", core.mapStatus("on_track").tone === "on");
check("on_track -> 'Sur la bonne voie'", core.mapStatus("on_track").label === "Sur la bonne voie");
check("at_risk -> 'À risque'", core.mapStatus("at_risk").label === "À risque");
check("off_track -> 'Compromis'", core.mapStatus("off_track").label === "Compromis");
check("off_track -> tone off", core.mapStatus("off_track").tone === "off");
check("done -> 'Terminé'", core.mapStatus("done").label === "Terminé");
check("paused -> 'Interrompu'", core.mapStatus("paused").label === "Interrompu");
check("pending -> 'En attente'", core.mapStatus("pending").label === "En attente");
check("cancelled -> 'Annulé'", core.mapStatus("cancelled").label === "Annulé");
check("valeur inconnue -> idle", core.mapStatus("zorglub").tone === "idle");

console.log("2. normPct");
check("0.58 traité comme 58 %", Math.abs(core.normPct(0.58) - 58) < 1e-6);
check("72 reste 72", core.normPct(72) === 72);
check("null reste null", core.normPct(null) === null);

console.log("3. formatValue");
check("pourcentage", core.formatValue("47", { type: "PERCENTAGE" }) === "47 %");
check("nombre nul -> n/d", core.formatValue(null, { type: "NUMBER" }) === "n/d");

console.log("4. computeProgress (croissant 4.2 -> 8, actuel 6.9)");
var p = core.computeProgress({ startValue: "4.2", targetValue: "8", snapshotValue: { value: "6.9" } });
check("≈ 71 %", Math.abs(p - 71.05) < 0.5);

console.log("5. computeProgress (décroissant 22 -> 10, actuel 19) : on veut une progression faible");
var p2 = core.computeProgress({ startValue: "22", targetValue: "10", snapshotValue: { value: "19" } });
check("≈ 25 %", Math.abs(p2 - 25) < 0.5);

console.log("6. normalizeGoal sur le jeu de démo");
var g = core.normalizeGoal(DEMO_DATA);
check("goal non null", g !== null);
check("clé ETF1-414", g.key === "ETF1-414");
check("statut global = risk", g.status.tone === "risk");
check("3 mesures de succès", g.successMeasures.length === 3);
check("1re mesure a une métrique", g.successMeasures[0].metrics.length === 1);
check("currentLabel formaté", g.successMeasures[0].metrics[0].currentLabel === "6,9");
check("barPct calculé", typeof g.successMeasures[0].metrics[0].barPct === "number");

console.log("7. normalizeGoal sur réponse vide");
check("data.goal null -> null", core.normalizeGoal({ data: { goal: null } }) === null);
check("réponse d'erreur GraphQL -> null", core.normalizeGoal({ errors: [{ message: "x" }] }) === null);

console.log("8. écriture : ids exposés + input de mutation");
var withIds = core.normalizeGoal({ data: { goal: {
  key: "ETF1-414", name: "G", id: "R29hbDoxMjM",
  state: { value: "on_track" }, progress: { percentage: 50 },
  metricTargets: { edges: [] },
  successMeasures: { edges: [ { node: {
    key: "ETF1-415", name: "M", archived: false, state: { value: "on_track" },
    progress: { percentage: 50 },
    metricTargets: { edges: [ { node: {
      id: "TWV0cmljVGFyZ2V0OjQ1Ng", startValue: "0", targetValue: "10",
      snapshotValue: { value: "4" }, metric: { name: "X", type: "NUMBER" }
    } } ] }
  } } ] }
} } });
check("goal.relayId exposé", withIds.relayId === "R29hbDoxMjM");
check("metric.relayId exposé", withIds.successMeasures[0].metrics[0].relayId === "TWV0cmljVGFyZ2V0OjQ1Ng");

var input = core.buildUpdateInput("R29hbDoxMjM", "TWV0cmljVGFyZ2V0OjQ1Ng", "8", "nouvelle note");
check("goalId dans l'input", input.goalId === "R29hbDoxMjM");
check("metricUpdate ciblé + valeur numérique", input.metricUpdate[0].targetId === "TWV0cmljVGFyZ2V0OjQ1Ng" && input.metricUpdate[0].newValue === 8);
var adfParsed = JSON.parse(input.summary);
check("summary ADF avec la note", adfParsed.content[0].content[0].text === "nouvelle note");

var inputNoVal = core.buildUpdateInput("R29hbDoxMjM", "TWV0cmljVGFyZ2V0OjQ1Ng", "", "juste une note");
check("sans valeur -> pas de metricUpdate", inputNoVal.metricUpdate === undefined);
var adfEmpty = JSON.parse(core.buildUpdateInput("g", null, null, "").summary);
check("note vide -> paragraphe vide valide", adfEmpty.content[0].type === "paragraph" && !adfEmpty.content[0].content);

console.log("9. statut : écriture (phase,score) = captures réelles ETF1-414");
var W = { on_track: [70, "in_progress"], at_risk: [50, "in_progress"], off_track: [30, "in_progress"],
          done: [null, "done"], cancelled: [null, "cancelled"], pending: [null, "pending"] };
Object.keys(W).forEach(function (k) {
  var i = core.buildStatusInput("R29hbDoxMjM", k, "");
  check(k + " -> phase " + W[k][1] + " / score " + JSON.stringify(W[k][0]),
        i && i.phase === W[k][1] && i.score === W[k][0]);
});
check("statut seul -> pas de metricUpdate", !("metricUpdate" in core.buildStatusInput("g", "on_track", "")));
check("statut inconnu -> input null (refus d'écrire)", core.buildStatusInput("g", "bidon", "") === null);

console.log("10. statut : lecture inverse (phase,score) -> clé");
check("(in_progress,70) -> on_track", core.statusFromState("in_progress", 70).value === "on_track");
check("(in_progress,50) -> at_risk", core.statusFromState("in_progress", 50).value === "at_risk");
check("(in_progress,30) -> off_track", core.statusFromState("in_progress", 30).value === "off_track");
check("(done,null) -> done", core.statusFromState("done", null).value === "done");
check("round-trip off_track écrit->relu", (function () {
  var w = core.buildStatusInput("g", "off_track", ""); return core.statusFromState(w.phase, w.score).value === "off_track";
})());

console.log("11. registre d'actions (buildAction / describeAction / actionLabel)");
var av = core.buildAction("metric_value", "Rg", { metricRelayId: "Rm", newValue: "8", note: "n" });
check("metric_value -> metricUpdate ciblé", av && av.metricUpdate[0].targetId === "Rm" && av.metricUpdate[0].newValue === 8);
check("metric_value sans valeur -> null", core.buildAction("metric_value", "Rg", { newValue: "" }) === null);
check("metric_value describe contient l'avant", core.describeAction("metric_value", { newValue: "8", note: "" }, { currentLabel: "6.9" }).indexOf("6.9") > -1);
var as = core.buildAction("status", "Rg", { statusKey: "off_track", note: "" });
check("status off_track -> phase/score 30", as && as.phase === "in_progress" && as.score === 30);
check("status -> pas de metricUpdate", as && !("metricUpdate" in as));
check("status inconnu -> null", core.buildAction("status", "Rg", { statusKey: "bidon" }) === null);
check("status describe from->to", core.describeAction("status", { statusKey: "on_track" }, { fromLabel: "À risque" }).indexOf("Sur la bonne voie") > -1);
check("actionLabel metric_value", core.actionLabel("metric_value") === "Mettre à jour la valeur");
check("actionLabel status", core.actionLabel("status") === "Changer le statut");
check("hasAction inconnu -> false", core.hasAction("nope") === false);
check("buildAction type inconnu -> null", core.buildAction("nope", "Rg", {}) === null);

console.log("12. action metric_target (départ/cible, canal persisted-query)");
var ARI = "ari:cloud:townsquare:SITE:metric-target/uuid";
var at = core.buildAction("metric_target", "Rg", { metricTargetAri: ARI, startValue: "7", targetValue: "11" });
check("metric_target valide -> payload nombres", at && at.startValue === 7 && at.targetValue === 11 && at.metricTargetAri === ARI);
check("metric_target sans ARI -> null", core.buildAction("metric_target", "Rg", { startValue: "7", targetValue: "11" }) === null);
check("metric_target départ==cible -> null", core.buildAction("metric_target", "Rg", { metricTargetAri: ARI, startValue: "5", targetValue: "5" }) === null);
check("metric_target borne vide -> null", core.buildAction("metric_target", "Rg", { metricTargetAri: ARI, startValue: "7", targetValue: "" }) === null);
check("metric_target describe avant->après", core.describeAction("metric_target", { startValue: "7", targetValue: "11" }, { startLabel: "4", targetLabel: "8" }).indexOf("11") > -1);
check("actionLabel metric_target", core.actionLabel("metric_target") === "Régler départ / cible");

console.log("13. buildActionMessage (routage par canal)");
var mv = core.buildActionMessage("metric_value", "Rg", { metricRelayId: "Rm", newValue: "8" });
check("metric_value -> POST_UPDATE + input", mv && mv.type === "POST_UPDATE" && mv.input.metricUpdate[0].newValue === 8);
var ms = core.buildActionMessage("status", "Rg", { statusKey: "off_track" });
check("status -> POST_UPDATE + phase/score", ms && ms.type === "POST_UPDATE" && ms.input.score === 30);
var mt = core.buildActionMessage("metric_target", "Rg", { metricTargetAri: ARI, startValue: "7", targetValue: "11" });
check("metric_target -> POST_EDIT_TARGET + ARI", mt && mt.type === "POST_EDIT_TARGET" && mt.metricTargetAri === ARI && mt.startValue === 7 && mt.targetValue === 11);
check("metric_target -> pas d'input createGoalUpdate", mt && !("input" in mt));
check("buildActionMessage invalide -> null", core.buildActionMessage("metric_target", "Rg", { startValue: "7" }) === null);

console.log("");
if (fails === 0) { console.log("TOUS LES TESTS PASSENT"); process.exit(0); }
else { console.log(fails + " test(s) en échec"); process.exit(1); }
