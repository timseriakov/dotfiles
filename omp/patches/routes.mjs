import { readFileSync } from "node:fs";
import { patchTmuxClipboard } from "./tmux-clipboard.mjs";

export function runPatchRoutes(ctx) {
  const {
    home,
    path,
    write,
    replaceAny,
    patchFile,
    patchFirstExistingFile,
    patchTuiFile,
    patchPiAiFile,
    patchAbsoluteFile,
    setupRuntimeStateLinks,
    rebuildBundledCli,
    patches,
  } = ctx;

  setupRuntimeStateLinks();

  const sourceRoutes = [
    [
      "utils/clipboard.ts",
      (content) => patchTmuxClipboard(content, { replaceAny }),
    ],
    [
      // 19.3.0 moved invokeBrowser out of tools/browser.ts into actions.ts.
      ["tools/browser/actions.ts", "tools/browser.ts"],
      (content) => patches.patchBrowserRelayOnly(content, { replaceAny }),
    ],
    [
      "stt/stt-controller.ts",
      (content) => patches.patchSttAudioDuck(content, { replaceAny }),
    ],
    ["cli.ts", patches.patchCliStartupPrepaint],
    ["modes/interactive-mode.ts", patches.patchInteractiveMode],
    [
      "modes/controllers/input-controller.ts",
      (content) =>
        patches.patchExpandedBtwDispatch(patches.patchInputController(content)),
    ],
    [
      "modes/controllers/selector-controller.ts",
      patches.patchRewindTmuxController,
    ],
    ["ui/overlays/pickers/rewind-selector.tsx", patches.patchRewindTmuxFork],
    ["ui/styles/pickers/rewind.ts", patches.patchRewindTmuxTermHint],
    ["web/search/provider.ts", patches.patchSerperProvider],
    ["web/search/provider-types.ts", patches.patchSerperProviderTypes],
    ["session/agent-session.ts", patches.patchSessionForkFile],
    ["predict/client.ts", patches.patchPredictClientSuffix],
    [
      "modes/controllers/composer-prediction-controller.ts",
      patches.patchComposerPredictionSlashGate,
    ],
    [
      "config/keybindings/tui-keybindings.ts",
      patches.patchTuiKeybindingsAcceptPredictionWord,
    ],
    ["session/session-manager.ts", patches.patchSessionManager],
    ["session/session-manager.ts", patches.patchSessionForkLeaf],
    ["session/session-paths.ts", patches.patchSessionPaths],
    ["session/turn-recovery.ts", patches.patchTurnRecovery],
    ["session/model-controls.ts", patches.patchModelControlsLunaPriority],
    ["session/model-controls.ts", patches.patchChillaxAlias],
    ["modes/settings.ts", patches.patchSettingsSchemaAttachmentPreview],
    ["config/keybindings/app-keybindings.ts", patches.patchKeybindingsConfig],
    ["ui/composer/vim.ts", patches.patchVimRuLayout],
    ["modes/view-model/status-line/types.ts", patches.patchStatusLineTypes],
    ["ui/status/format.ts", patches.patchStatusFormat],
    ["ui/status/segments.ts", patches.patchStatusSegments],
    ["ui/status/status-line.tsx", patches.patchStatusLineSubagentBadge],
    ["ui/status/status-line.tsx", patches.patchStatusPriorities],
    ["ui/status/composer-facts.tsx", patches.patchComposerFactsSubagentBadge],
    ["ui/status/segments.ts", patches.patchSessionNameColor],
    ["modes/interactive/frame.tsx", patches.patchWelcomeFrame],
    ["modes/interactive/frame.tsx", patches.patchWorkingBandGap],
    ["modes/interactive-mode.ts", patches.patchQuietWelcomeStartup],
    ["modes/interactive-mode.ts", patches.patchWorkingTitle],
    ["ui/styles/messages/summary.ts", patches.patchSummaryDividerRule],
    ["ui/styles/messages/user.ts", patches.patchUserMessageImages],
    ["ui/styles/status/top.ts", patches.patchStatusTop],
    ["ui/styles/status/status-line.ts", patches.patchStatusNarrowLabels],
    ["ui/styles/composer/shapes.ts", patches.patchComposerShapes],
    ["ui/composer/chips.tsx", patches.patchComposerChipsPreviewSize],
    ["ui/composer/composer.tsx", patches.patchComposerChipBandRows],
    ["ui/composer/composer.tsx", patches.patchComposerPredictionWordAccept],
    ["ui/composer/composer.tsx", patches.patchComposerDictationSubmit],
    ["modes/interactive-mode.ts", patches.patchInteractiveModeDictationSubmit],
    ["ui/styles/composer/chips.ts", patches.patchComposerChipsPreviewStyle],
    ["modes/magic-keywords.ts", patches.patchMagicKeywords],
    ["goals/tools/goal-tool.ts", patches.patchGoalTool],
    ["slash-commands/builtin-lifecycle.ts", patches.patchBtwAliases],
    ["slash-commands/builtin-collaboration.ts", patches.patchAdvisorAliases],
    ["extensibility/extensions/loader.ts", patches.patchExtensionLoader],
    ["discovery/helpers.ts", patches.patchDiscoveryHelpers],
    [
      "extensibility/legacy-pi-coding-agent-shim.ts",
      patches.patchLegacyModelRuntime,
    ],
  ];

  for (const [target, patch] of sourceRoutes) {
    if (Array.isArray(target)) patchFirstExistingFile(target, patch);
    else patchFile(target, patch);
  }

  // 19.2 rewrote @oh-my-pi/pi-tui and moved the terminal renderers into this
  // package; the old pi-tui source routes have no target here (see AGENTS.md).
  patchTuiFile("term/painters/editor.ts", patches.patchEditorGhostGap);
  patchTuiFile("term/painters/status.ts", patches.patchStatusFit);
  patchTuiFile("driver/images/store.ts", patches.patchTerminalImagesInvalidate);
  patchTuiFile("host.ts", patches.patchHostFocusRetransmit);
  const piAiRoutes = [
    ["types.ts", patches.patchPiAiTypes],
    ["providers/openai-completions.ts", patches.patchPiAiOpenAICompletions],
  ];
  for (const [target, patch] of piAiRoutes) patchPiAiFile(target, patch);

  for (const file of [
    "plannotator-tailnet-runtime.mjs",
    "plannotator-tailnet.ts",
  ]) {
    write(
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension",
        file,
      ),
      readFileSync(new URL(file, import.meta.url), "utf8"),
    );
  }

  const pluginRoutes = [
    ...[".omp/plugins", ".omp/agent/npm"].map((root) => [
      path.join(home, root, "node_modules/@plannotator/pi-extension/inbox.ts"),
      `refresh Plannotator Inbox on session branch (${root})`,
      (content) => patches.patchPlannotatorInboxBranch(content, { replaceAny }),
    ]),
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/index.ts",
      ),
      "Plannotator extension uses host pi-tui shortcuts",
      (content) => patches.patchPlannotatorPhaseBranch(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/agent/npm/node_modules/@plannotator/pi-extension/index.ts",
      ),
      "Plannotator npm-tree copy uses host pi-tui shortcuts",
      (content) => patches.patchPlannotatorPhaseBranch(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/plannotator-browser.ts",
      ),
      "open Plannotator in system browser and retain access metadata",
      (content) =>
        patches.patchPlannotatorBrowserOpen(
          patches.patchPlannotatorBrowserNotification(content, { replaceAny }),
          { replaceAny },
        ),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/server/network.ts",
      ),
      "bind Plannotator Tailscale servers on loopback",
      (content) =>
        patches.patchPlannotatorLoopbackPort(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/server/request-host-guard.ts",
      ),
      "allow exact Plannotator Tailscale hostname",
      (content) => patches.patchPlannotatorGuard(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/server/ai-runtime.ts",
      ),
      "answer Ask this session on verified Tailscale hostname",
      (content) => patches.patchPlannotatorAIGuard(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/server/serverPlan.ts",
      ),
      "publish Plannotator plan over verified Tailscale HTTPS",
      (content) => patches.patchPlannotatorPlanTailnet(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/server/serverReview.ts",
      ),
      "publish Plannotator review over verified Tailscale HTTPS",
      (content) =>
        patches.patchPlannotatorReviewTailnet(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/server/serverAnnotate.ts",
      ),
      "publish Plannotator annotate over verified Tailscale HTTPS",
      (content) => patches.patchPlannotatorPlanTailnet(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/session-opened.ts",
      ),
      "announce verified Plannotator HTTPS or local fallback",
      (content) =>
        patches.patchPlannotatorAnnouncement(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/index.ts",
      ),
      "include Plannotator HTTPS status in opened notifications",
      (content) =>
        patches.patchPlannotatorNotifications(content, { replaceAny }),
    ],
    [
      path.join(
        home,
        ".omp/plugins/node_modules/@plannotator/pi-extension/index.ts",
      ),
      "add Plannotator message picker command",
      (content) => patches.patchPlannotatorMessagePicker(content),
    ],
    [
      path.join(
        home,
        ".omp/agent/npm/node_modules/@plannotator/pi-extension/index.ts",
      ),
      "add Plannotator message picker command (npm copy)",
      (content) => patches.patchPlannotatorMessagePicker(content),
    ],
  ];
  for (const [target, label, patch] of pluginRoutes)
    patchAbsoluteFile(target, label, patch);

  const piCatalogRoot = path.join(
    home,
    ".bun/install/global/node_modules/@oh-my-pi/pi-catalog/src",
  );
  patchAbsoluteFile(
    path.join(piCatalogRoot, "compat/rules.json"),
    "pi-catalog/compat/rules.json (Serper web model)",
    patches.patchSerperRulesJson,
  );
  patchAbsoluteFile(
    path.join(piCatalogRoot, "compat/rules/providers/web.kdl"),
    "pi-catalog/compat/rules/providers/web.kdl (Serper web model)",
    patches.patchSerperWebKdl,
  );
  patchAbsoluteFile(
    path.join(piCatalogRoot, "models.json"),
    "pi-catalog/models.json (Serper web runtime model)",
    patches.patchSerperModelsJson,
  );

  const serperAdapter = readFileSync(
    new URL("./serper.ts", import.meta.url),
    "utf8",
  );
  if (!serperAdapter.includes("export class SerperProvider")) {
    throw new Error(
      "Serper adapter patches/serper.ts is missing its SerperProvider export.",
    );
  }
  write(
    path.join(
      home,
      ".bun/install/global/node_modules/@oh-my-pi/pi-coding-agent/src/web/search/providers/serper.ts",
    ),
    serperAdapter,
  );

  rebuildBundledCli();
}
