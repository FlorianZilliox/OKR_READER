/*
 * config.js — source de configuration unique, partagée par la page (window)
 * ET par le service worker (self, via importScripts). Tout ce qui est propre à
 * l'instance Atlassian ou aux réglages par défaut vit ici, et nulle part ailleurs.
 * Faire évoluer la cible (autre site, autre endpoint) = éditer ce seul fichier.
 */
(function (root) {
  "use strict";

  var SITE_ID = "8f399121-fea8-4dc4-9ebf-9575b6fcfbb5"; // e-tf1.atlassian.net

  var config = {
    SITE_ID: SITE_ID,
    // Gateway townsquare : query/mutation en texte, auth par cookie de session. ROBUSTE.
    GQL_ENDPOINT: "https://home.atlassian.com/gateway/api/townsquare/s/" + SITE_ID + "/graphql",
    HOME_URL: "https://home.atlassian.com",
    HOME_MATCH: "https://home.atlassian.com/*",
    // Beta : les 48 success measures (Metric=AttachedMetric) de l'instance e-tf1,
    // mises en dur. Pour changer le périmètre, éditer cette liste (ou via l'engrenage).
    DEFAULT_KEYS: [
      "ETF1-360", "ETF1-390", "ETF1-391", "ETF1-392", "ETF1-393", "ETF1-394",
      "ETF1-395", "ETF1-396", "ETF1-397", "ETF1-398", "ETF1-399", "ETF1-400",
      "ETF1-401", "ETF1-402", "ETF1-403", "ETF1-404", "ETF1-405", "ETF1-406",
      "ETF1-407", "ETF1-408", "ETF1-409", "ETF1-410", "ETF1-411", "ETF1-412",
      "ETF1-413", "ETF1-414", "ETF1-415", "ETF1-416", "ETF1-417", "ETF1-418",
      "ETF1-419", "ETF1-420", "ETF1-421", "ETF1-422", "ETF1-423", "ETF1-424",
      "ETF1-425", "ETF1-426", "ETF1-427", "ETF1-428", "ETF1-429", "ETF1-430",
      "ETF1-431", "ETF1-432", "ETF1-433", "ETF1-434", "ETF1-435", "ETF1-436"
    ],
    BRAND: "Goals Pulse",

    /*
     * Édition départ/cible d'une mesure (le "set up initial"). FRAGILE par nature :
     * Atlassian n'expose cette mutation QU'EN persisted query, identifiée par un
     * HASH versionné côté Atlassian. Le jour où Atlassian le régénère, l'appel
     * renvoie "PersistedQueryNotFound" et SEULE cette fonction casse (le reste de
     * l'extension est sur le canal townsquare robuste). Pour réparer : recapturer
     * l'appel useEditMetricTargetMutation et remplacer PQ_HASH ci-dessous.
     */
    EDIT_TARGET: {
      PQ_BASE: "https://home.atlassian.com/gateway/api/graphql/pq/",
      PQ_HASH: "eec8a5c6df3fc8c7a4eda0b4c62395db5d3c56bece60f0f8ab195fa38c6e259e",
      OP_NAME: "useEditMetricTargetMutation",
      QUERY_CONTEXT: "ari:cloud:platform::site/" + SITE_ID,
      // Flags de schéma. Copiés À L'IDENTIQUE de la capture réseau (ne pas deviner).
      EXPERIMENTAL_API: "ariGraph,boardCardMove,deleteCard,JiraJqlBuilder,SoftwareCardTypeTransitions,jira-releases-v0,JiraDevOps,JiraDevOpsProviders,createCustomFilter,updateCustomFilter,deleteCustomFilter,customFilters,PermissionScheme,JiraIssue,projectStyle,startSprintPrototype,AddIssuesToFixVersion,JiraVersionResult,JiraIssueConnectionJql,JiraFieldOptionSearching,JiraIssueFieldMutations,JiraIssueDevInfoDetails,JiraIssueDevSummaryCache,JiraVersionWarningConfig,JiraReleaseNotesConfiguration,JiraUpdateReleaseNotesConfiguration,ReleaseNotes,ReleaseNotesOptions,DeploymentsFeaturePrecondition,UpdateVersionWarningConfig,UpdateVersionName,UpdateVersionDescription,UpdateVersionStartDate,UpdateVersionReleaseDate,VersionsForProject,RelatedWork,SuggestedRelatedWorkCategories,setIssueMediaVisibility,toggleBoardFeature,DevOpsProvider,DevOpsSummarisedDeployments,JiraProject,DevOpsSummarisedEntities,RoadmapsMutation,RoadmapsQuery,JiraApplicationProperties,JiraIssueSearch,JiraFilter,featureGroups,setBoardEstimationType,devOps,softwareBoards,name,AddRelatedWorkToVersion,RemoveRelatedWorkFromVersion,admins,canAdministerBoard,jql,globalCardCreateAdditionalFields,GlobalTimeTrackingSettings,ReleaseNotesOptions,search-experience,MoveOrRemoveIssuesToFixVersion,compass-beta,JiraIssueSearchStatus,Townsquare,JiraNavigationItems,JiraVersionsForProjects,columnConfigs,help-object-store-agg-beta,HelpCenterReorderTopics,polaris-v0"
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = config;
  if (root) root.GoalsConfig = config;
})(typeof self !== "undefined" ? self : (typeof window !== "undefined" ? window : this));
