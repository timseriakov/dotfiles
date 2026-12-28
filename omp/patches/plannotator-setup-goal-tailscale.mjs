export function replaceExactlyOnce(source, before, after, label) {
  const count = (text, needle) => text.split(needle).length - 1;
  if (count(source, after) === 1) return source;
  const befores = Array.isArray(before) ? before : [before];
  const found = befores.filter((candidate) => count(source, candidate) === 1);
  if (found.length === 1) return source.replace(found[0], () => after);
  throw new Error(
    `Plannotator setup-goal patch drift at ${label}; refusing to build.`,
  );
}

const CLI_COMMANDS_BEFORE =
  'const TAILSCALE_COMMANDS = new Set(["review", "annotate", "annotate-last", "last"]);';
const CLI_COMMANDS_AFTER =
  'const TAILSCALE_COMMANDS = new Set(["review", "annotate", "annotate-last", "last", "setup-goal"]);';
const CLI_ERROR_BEFORE =
  '      "--tailscale is only supported with: plannotator review, annotate, annotate-last (last)",';
const CLI_ERROR_AFTER =
  '      "--tailscale is only supported with: plannotator review, annotate, annotate-last (last), setup-goal",';
const CLI_READY_BEFORE = [
  `    onReady: (url, isRemote, port) => {
      handleGoalSetupServerReady(url, isRemote, port);
    },`,
  "    onReady: (url, isRemote, port) => handleGoalSetupServerReady(url, isRemote, port),",
];
const CLI_READY_AFTER = `    onReady: async (url, isRemote, port) => {
      if (tailscaleFlag) {
        await openBrowser(await handleTailscaleReady(port));
        return;
      }
      await handleGoalSetupServerReady(url, isRemote, port);
    },`;

export function patchSetupGoalTailnetSources({ cli, goalSetup }) {
  let patchedCli = cli;
  for (const [before, after, label] of [
    [
      CLI_COMMANDS_BEFORE,
      CLI_COMMANDS_AFTER,
      "setup-goal --tailscale command allowlist",
    ],
    [CLI_ERROR_BEFORE, CLI_ERROR_AFTER, "setup-goal --tailscale usage error"],
    [
      'import { announceTailscaleSession, enableTailscaleServe } from "@plannotator/server/tailscale-serve";',
      'import { announceTailscaleSession, enableTailscaleServe, takeDownOwnServeMapping } from "@plannotator/server/tailscale-serve";\nimport { allowServedHostname } from "../../../packages/server/request-host-guard";\nimport { runTailscale } from "@plannotator/shared/tailscale";',
      "reuse native owned-route cleanup",
    ],
    [
      "    ({ url } = enableTailscaleServe(port));",
      `    const setupGoal = args[0] === "setup-goal";
    ({ url } = enableTailscaleServe(port, undefined, { persist: setupGoal }));
    if (setupGoal) {
      allowServedHostname(new URL(url).hostname);
      process.once("exit", () => {
        if (takeDownOwnServeMapping(runTailscale, port, [\`http://127.0.0.1:\${port}\`]) === "failed") {
          process.stderr.write(\`[plannotator] Could not verify/remove own route on port \${port}; inspect tailscale serve status.\\n\`);
        }
      });
      process.once("SIGHUP", () => process.exit(129));
    }`,
      "setup-goal removes only a route it still owns",
    ],
    [
      "async function handleTailscaleReady(port: number, guide?: string, hasSessionBridge = false): Promise<void> {",
      "async function handleTailscaleReady(port: number, guide?: string, hasSessionBridge = false): Promise<string> {",
      "return native tailnet URL",
    ],
    [
      "  await announceTailscaleSession(reviewReaderUrl(url, guide), port);\n}",
      "  await announceTailscaleSession(reviewReaderUrl(url, guide), port);\n  return url;\n}",
      "native tailnet URL after announcement",
    ],
    [
      ' <bundle.json | -> [--json]\\n" +',
      ' <bundle.json | -> [--json] [--tailscale]\\n" +',
      "setup-goal usage",
    ],
    [
      CLI_READY_BEFORE,
      CLI_READY_AFTER,
      "setup-goal tailnet startup and browser",
    ],
  ]) {
    patchedCli = replaceExactlyOnce(patchedCli, before, after, label);
  }

  // 0.29.29 natively awaits onReady and stops the server on rejection.
  return { cli: patchedCli, goalSetup };
}
