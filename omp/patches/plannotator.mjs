export function patchPlannotatorBrowserNotification(content, { replaceAny }) {
  const current = `\tconst failedLocally = !notOpening && !isRemoteSession() && !browserResult.opened;\n\tif (!announcedInTurn) {\n\t\tconst suffix = notOpening\n\t\t\t? \` — \${notOpening}\`\n\t\t\t: failedLocally ? " (could not open a browser automatically; open this URL)" : "";\n\t\tctx.ui.notify(\`Plannotator session ready: \${serverUrl}\${suffix}\`, "info");\n\t} else if (failedLocally) {\n\t\tctx.ui.notify(\`Could not open a browser automatically. Open \${serverUrl} to review.\`, "info");\n\t}`;
  const patched = `\tconst failedLocally = !notOpening && !isRemoteSession() && !browserResult.opened;\n\tif (!announcedInTurn || isRemoteSession()) {\n\t\tconst suffix = notOpening\n\t\t\t? \` — \${notOpening}\`\n\t\t\t: failedLocally ? " (could not open a browser automatically; open this URL)" : "";\n\t\tctx.ui.notify(\`Plannotator session ready: \${serverUrl}\${suffix}\`, "info");\n\t} else if (failedLocally) {\n\t\tctx.ui.notify(\`Could not open a browser automatically. Open \${serverUrl} to review.\`, "info");\n\t}`;
  return replaceAny(
    content,
    [current, patched],
    patched,
    "open Plannotator in local RPC sessions",
  ).content;
}

function patchTailnetServer(content, { replaceAny }) {
  const replace = (old, updated, label) => {
    content = replaceAny(
      content,
      Array.isArray(old) ? old : [old],
      updated,
      label,
    ).content;
  };
  replace(
    'import { createRequestHostGuard } from "./request-host-guard.ts";',
    'import { createRequestHostGuard } from "./request-host-guard.ts";\nimport { preparePlannotatorTailnet, publishPlannotatorTailnet } from "../plannotator-tailnet.ts";',
    "import native Tailscale lifecycle",
  );
  replace(
    "\turl: string;",
    "\turl: string;\n\tlocalUrl: string;\n\ttailnetDiagnostic?: string;",
    "return local fallback metadata",
  );
  replace(
    "const requestHostGuard = createRequestHostGuard();",
    "const tailnetSetup = preparePlannotatorTailnet();\n\tconst requestHostGuard = createRequestHostGuard(tailnetSetup.host);",
    "allow current exact tailnet hostname",
  );
  replace(
    "let boundPort: number | undefined;",
    "let boundPort: number | undefined;\n\tlet tailnetAccess: { host?: string; owners?: readonly string[] } | undefined;",
    "track published tailnet access",
  );
  if (
    content.includes("await listenOnPort(server)") ||
    content.includes('await listenOnPort(server, "127.0.0.1")')
  ) {
    replace(
      ["await listenOnPort(server)", 'await listenOnPort(server, "127.0.0.1")'],
      'await listenOnPort(server, undefined, "127.0.0.1")',
      "keep review listener on loopback",
    );
  }
  const planCall =
    "await listenOnPort(server, reusePort ? takeDeniedPlanPort(project, historySlug) : undefined);";
  if (content.includes(planCall)) {
    replace(
      planCall,
      'await listenOnPort(server, reusePort ? takeDeniedPlanPort(project, historySlug) : undefined, "127.0.0.1");',
      "keep plan listener on loopback",
    );
  }
  replace(
    "boundPort = port;",
    "boundPort = port;\n\tconst localUrl = `http://127.0.0.1:${port}`;\n\tconst tailnet = await publishPlannotatorTailnet(tailnetSetup, port, localUrl);",
    "publish current dynamic port",
  );
  const publishLine =
    "const tailnet = await publishPlannotatorTailnet(tailnetSetup, port, localUrl);";
  replace(
    publishLine,
    `${publishLine}\n\tif (tailnet.url && tailnetSetup.host) {\n\t\ttailnetAccess = { host: tailnetSetup.host, owners: tailnetSetup.owners };\n\t}`,
    "activate Ask this session after published tailnet",
  );
  replace(
    "stop: () => {",
    "stop: () => {\n\t\t\ttailnet.cleanup();",
    "clean up owned Serve route",
  );
  for (const [oldCall, oldPatchedCall, updatedCall, label] of [
    [
      "createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort })",
      "createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort, getTailnetHost: () => tailnetSetup.host })",
      "createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort, getTailnetAccess: () => tailnetAccess })",
      "allow Ask this session over verified plan tailnet",
    ],
    [
      "createPiAIRuntime({ getCwd: resolveAgentCwd, sessionBridge: options.sessionBridge, getServerPort: () => boundPort })",
      "createPiAIRuntime({ getCwd: resolveAgentCwd, sessionBridge: options.sessionBridge, getServerPort: () => boundPort, getTailnetHost: () => tailnetSetup.host })",
      "createPiAIRuntime({ getCwd: resolveAgentCwd, sessionBridge: options.sessionBridge, getServerPort: () => boundPort, getTailnetAccess: () => tailnetAccess })",
      "allow Ask this session over verified review tailnet",
    ],
    [
      "createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort, ...(options.liveApp ? { localHostname: null } : {}) })",
      "createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort, getTailnetHost: () => tailnetSetup.host, ...(options.liveApp ? { localHostname: null } : {}) })",
      "createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort, getTailnetAccess: () => tailnetAccess, ...(options.liveApp ? { localHostname: null } : {}) })",
      "allow Ask this session over verified annotate tailnet",
    ],
  ]) {
    if (
      content.includes(oldCall) ||
      content.includes(oldPatchedCall) ||
      content.includes(updatedCall)
    ) {
      replace([oldCall, oldPatchedCall, updatedCall], updatedCall, label);
    }
  }
  return content;
}

export function patchPlannotatorPlanTailnet(content, context) {
  let out = patchTailnetServer(content, context);
  const patchedUrl = "tailnetDiagnostic: tailnet.diagnostic,";
  if (!out.includes(patchedUrl)) {
    const currentUrl = "url: buildAdvertisedUrl(port),";
    if (out.includes(currentUrl)) {
      out = context.replaceAny(
        out,
        [currentUrl],
        "url: tailnet.url ?? localUrl,\n\t\tlocalUrl,\n\t\ttailnetDiagnostic: tailnet.diagnostic,",
        "announce verified session URL",
      ).content;
    } else {
      out = context.replaceAny(
        out,
        [
          "url: options.liveApp ? `http://localhost:${port}` : buildAdvertisedUrl(port),",
        ],
        "url: options.liveApp ? `http://localhost:${port}` : tailnet.url ?? localUrl,\n\t\tlocalUrl,\n\t\ttailnetDiagnostic: tailnet.diagnostic,",
        "announce verified session URL",
      ).content;
    }
  }
  if (out.includes("supportsAnnotateAgentTerminalMode")) {
    out = context.replaceAny(
      out,
      [
        'enabled: supportsAnnotateAgentTerminalMode(options.mode || "annotate"),',
      ],
      'enabled: supportsAnnotateAgentTerminalMode(options.mode || "annotate") && (!tailnetSetup.host || process.env.PLANNOTATOR_AGENT_TERMINAL_REMOTE === "1"),',
      "keep tailnet terminal disabled by default",
    ).content;
    out = context.replaceAny(
      out,
      [
        "\t} catch (error) {\n\t\tdisposeFailedStart();\n\t\tthrow error;\n\t}\n\tagentTerminalCapability",
      ],
      "\t} catch (error) {\n\t\ttailnet.cleanup();\n\t\tdisposeFailedStart();\n\t\tthrow error;\n\t}\n\tagentTerminalCapability",
      "clean tailnet after failed annotate startup",
    ).content;
  }
  return out;
}

export function patchPlannotatorReviewTailnet(content, context) {
  let out = patchTailnetServer(content, context);
  out = context.replaceAny(
    out,
    ["serverUrl = buildAdvertisedUrl(port);"],
    "serverUrl = tailnet.url ?? localUrl;",
    "use verified HTTPS for code review",
  ).content;
  return context.replaceAny(
    out,
    ["url: serverUrl,"],
    "url: serverUrl,\n\t\tlocalUrl,\n\ttailnetDiagnostic: tailnet.diagnostic,",
    "return review access metadata",
  ).content;
}

export function patchPlannotatorGuard(content, { replaceAny }) {
  let out = replaceAny(
    content,
    ["export function createRequestHostGuard(): PiRequestHostGuard {"],
    "export function createRequestHostGuard(tailnetHost?: string): PiRequestHostGuard {",
    "accept exact current tailnet host",
  ).content;
  return replaceAny(
    out,
    ["if (isAllowedRequestHost(host, policy)) return true;"],
    "if (isAllowedRequestHost(host, policy)) return true;\n\t\tif (tailnetHost && isAllowedRequestHost(host, { ...policy, extraHosts: [tailnetHost] })) return true;",
    "preserve guard and add exact hostname",
  ).content;
}

export function patchPlannotatorAIGuard(content, { replaceAny }) {
  let out = content;
  const tailnetImports =
    'import { cameThroughTailscale, tailnetAudience } from "../generated/tailnet-audience.ts";\nimport { isServedTailnetHost } from "../generated/inbox/tailnet.ts";';
  if (!out.includes(tailnetImports)) {
    const oldImportPair =
      'import { isLoopbackHostHeader } from "../generated/loopback-host.ts";\nimport { hostnameFromHostHeader } from "../generated/request-host.ts";';
    if (out.includes(oldImportPair)) {
      out = replaceAny(
        out,
        [oldImportPair],
        'import { isLoopbackHostHeader } from "../generated/loopback-host.ts";\n' +
          tailnetImports,
        "replace host parser with tailnet audience imports",
      ).content;
    } else {
      out = replaceAny(
        out,
        [
          'import { isLoopbackHostHeader } from "../generated/loopback-host.ts";',
        ],
        'import { isLoopbackHostHeader } from "../generated/loopback-host.ts";\n' +
          tailnetImports,
        "import tailnet audience guard",
      ).content;
    }
  }
  const tailnetOption =
    "\t/**\n\t * Verified Tailscale publish target; accepted beside loopback once the\n\t * session is published so its owner can ask the session.\n\t */\n\tgetTailnetAccess?: () => { host?: string; owners?: readonly string[] } | undefined;";
  const oldTailnetOption =
    '\t/**\n\t * Exact Tailscale hostname this server is verified on, accepted beside\n\t * loopback for "Ask this session" so a tailnet page can reach its session.\n\t */\n\tgetTailnetHost?: () => string | undefined;';
  if (!out.includes(tailnetOption)) {
    if (out.includes(oldTailnetOption)) {
      out = replaceAny(
        out,
        [oldTailnetOption],
        tailnetOption,
        "accept verified tailnet access",
      ).content;
    } else {
      out = replaceAny(
        out,
        ["\tlocalHostname?: string | null;"],
        "\tlocalHostname?: string | null;\n" + tailnetOption,
        "accept verified tailnet access",
      ).content;
    }
  }
  const askSessionAllowed = `\t\tconst askSessionAllowed = (req: Request) => {
\t\t\tconst host = req.headers.get("host");
\t\t\tconst port = options.getServerPort?.();
\t\t\tif (!cameThroughTailscale(req.headers) && isLoopbackHostHeader(host, port, localHostname)) return true;
\t\t\tconst access = options.getTailnetAccess?.();
\t\t\tif (!access?.host || !access.owners?.length || typeof port !== "number") return false;
\t\t\tif (tailnetAudience(req.headers, access.owners) !== "owner") return false;
\t\t\tconst servedHost = access.host.trim().toLowerCase();
\t\t\tconst bareHost = host?.trim().toLowerCase();
\t\t\tif (bareHost === servedHost || bareHost === servedHost + ".") return port === 443;
\t\t\treturn isServedTailnetHost(host ?? null, servedHost, port);
\t\t};`;
  if (!out.includes(askSessionAllowed)) {
    const askSessionUnpatched =
      '\t\tconst askSessionAllowed = (req: Request) =>\n\t\t\tisLoopbackHostHeader(req.headers.get("host"), options.getServerPort?.(), localHostname);';
    const oldTailnetHostGuard = `\t\tconst askSessionAllowed = (req: Request) => {
\t\t\tconst host = req.headers.get("host");
\t\t\tif (isLoopbackHostHeader(host, options.getServerPort?.(), localHostname)) return true;
\t\t\tconst tailnetHost = options.getTailnetHost?.()?.trim().toLowerCase().replace(/\\.$/, "");
\t\t\treturn !!tailnetHost && hostnameFromHostHeader(host) === tailnetHost;
\t\t};`;
    out = replaceAny(
      out,
      [askSessionUnpatched, oldTailnetHostGuard],
      askSessionAllowed,
      "answer Ask this session for local and owner tailnet tabs",
    ).content;
  }
  return out;
}

export function patchPlannotatorLoopbackPort(content, { replaceAny }) {
  let out = replaceAny(
    content,
    [
      'export async function listenOnPort(\n\tserver: Server,\n\tpreferredPort?: number,\n): Promise<{ port: number; portSource: "env" | "remote-default" | "random" }> {',
      'export async function listenOnPort(\n\tserver: Server,\n): Promise<{ port: number; portSource: "env" | "remote-default" | "random" }> {',
    ],
    'export async function listenOnPort(\n\tserver: Server,\n\tpreferredPort?: number,\n\thostname = getServerHostname(),\n): Promise<{ port: number; portSource: "env" | "remote-default" | "random" }> {',
    "allow explicit loopback listener",
  ).content;
  return replaceAny(
    out,
    ["server.listen(port, getServerHostname());"],
    "server.listen(port, hostname);",
    "use requested listener host",
  ).content;
}

export function patchPlannotatorBrowserOpen(content, { replaceAny }) {
  let out = replaceAny(
    content,
    ['import { openBrowser, isRemoteSession } from "./server/network.ts";'],
    'import { openBrowser, isRemoteSession } from "./server/network.ts";\nimport { openPlannotatorBrowser } from "./plannotator-tailnet.ts";',
    "import system-browser launcher",
  ).content;
  const replacements = [
    [
      "const browserResult = await openBrowser(serverUrl);",
      "const browserResult = await openPlannotatorBrowser(serverUrl);",
      "open user review in system browser",
    ],
    [
      "export interface BrowserDecisionSession<T> {\n\turl: string;",
      "export interface BrowserDecisionSession<T> {\n\turl: string;\n\tlocalUrl?: string;\n\ttailnetDiagnostic?: string;",
      "expose review access metadata",
    ],
    [
      "server: { url: string; stop: () => void; hostControl?: HostControl },",
      "server: { url: string; localUrl?: string; tailnetDiagnostic?: string; stop: () => void; hostControl?: HostControl },",
      "accept review access metadata",
    ],
    [
      "\t\turl: server.url,",
      "\t\turl: server.url,\n\t\tlocalUrl: server.localUrl,\n\t\ttailnetDiagnostic: server.tailnetDiagnostic,",
      "retain metadata in browser session",
    ],
  ];
  for (const [old, updated, label] of replacements)
    out = replaceAny(out, [old], updated, label).content;
  return out;
}

export function patchPlannotatorAnnouncement(content, { replaceAny }) {
  const announcementImport =
    'import { plannotatorTailnetAnnouncement } from "./plannotator-tailnet-runtime.mjs";';
  let out = content.includes(announcementImport)
    ? content
    : replaceAny(
        content,
        [
          'import { isRemoteSession, isUrlHostOverridden } from "./server/network.ts";',
          'import { isRemoteSession } from "./server/network.ts";',
          'import { isRemoteSession } from "./server/network.ts";\nimport { isLocalOnlyAdvertisedUrl } from "./generated/advertised-url.ts";',
        ],
        `import { plannotatorTailnetAnnouncement } from "./plannotator-tailnet-runtime.mjs";\nimport { isRemoteSession } from "./server/network.ts";`,
        "import verified access announcement",
      ).content;
  out = replaceAny(
    out,
    [
      "export function sessionOpenedMessage(label: string, url: string): string {",
      "export function sessionOpenedMessage(label: string, url: string, access?: { localUrl?: string; tailnetDiagnostic?: string }): string {",
    ],
    "export function sessionOpenedMessage(label: string, url: string, access?: { localUrl?: string; tailnetDiagnostic?: string }): string {",
    "include session access result",
  ).content;
  return replaceAny(
    out,
    [
      "if (!isRemoteSession()) return `${label} at ${url}.${tail}`;",
      "if (!isRemoteSession()) return `${label} at ${url}\\n${tail.trimStart()}`;",
      "if (!isRemoteSession() || access?.localUrl) return `${label} at ${url}.${plannotatorTailnetAnnouncement(access)}${tail}`;",
      "if (!isRemoteSession() || access?.localUrl) return `${label} at ${url}${plannotatorTailnetAnnouncement(access)}\\n${tail.trimStart()}`;",
    ],
    "if (!isRemoteSession() || access?.localUrl) return `${label} at ${url}${plannotatorTailnetAnnouncement(access)}\\n${tail.trimStart()}`;",
    "show verified HTTPS or explicit fallback",
  ).content;
}

export function patchPlannotatorNotifications(content, { replaceAny }) {
  for (const label of [
    "Code review opened",
    "Annotation opened",
    "Last-message annotation opened",
    "Plannotator: plan review opened",
  ]) {
    const old = `sessionOpenedMessage("${label}", session.url)`;
    const updated = `sessionOpenedMessage("${label}", session.url, session)`;
    const selectedMessage = `sessionOpenedMessage(selectedMessageId ? "Message annotation opened" : "${label}", session.url, session)`;
    if (content.includes(selectedMessage)) continue;
    content = replaceAny(
      content,
      [old],
      updated,
      `announce access for ${label}`,
    ).content;
  }
  return content;
}

export function patchPlannotatorInboxBranch(content, { replaceAny }) {
  return replaceAny(
    content,
    ['\tif (detectPiHost(pi) === "oh-my-pi") pi.on("session_switch", update);'],
    '\tif (detectPiHost(pi) === "oh-my-pi") {\n\t\tpi.on("session_switch", update);\n\t\tpi.on("session_branch", update);\n\t}',
    "refresh Plannotator Inbox on OMP session branch",
  ).content;
}

export function patchPlannotatorPhaseBranch(content, { replaceAny }) {
  let out = replaceAny(
    content,
    [
      '\tif (piHost === "oh-my-pi") pi.on("session_switch" as "session_start", async (_event, ctx) => {',
    ],
    "\tconst onOmpSessionChange = async (_event: unknown, ctx: ExtensionContext) => {",
    "extract Plannotator OMP session change handler",
  ).content;
  out = replaceAny(
    out,
    [
      '\t\tawait resyncPhaseFromSession(ctx, { phaseWhenUnrecorded: "idle", warnOnPlanning: true });\n\t});',
    ],
    '\t\tawait resyncPhaseFromSession(ctx, { phaseWhenUnrecorded: "idle", warnOnPlanning: true });\n\t};\n\tif (piHost === "oh-my-pi") {\n\t\tpi.on("session_switch" as "session_start", onOmpSessionChange);\n\t\tpi.on("session_branch" as "session_start", onOmpSessionChange);\n\t}',
    "resync Plannotator phase on OMP session branch",
  ).content;
  return out;
}
