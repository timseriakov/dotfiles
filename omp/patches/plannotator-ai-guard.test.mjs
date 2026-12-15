import assert from "node:assert/strict";
import { test } from "node:test";
import {
  patchPlannotatorAIGuard,
  patchPlannotatorPlanTailnet,
} from "./plannotator.mjs";

function replaceAny(content, alternatives, replacement) {
  if (content.includes(replacement)) return { content };
  const matches = alternatives.filter((old) => content.split(old).length === 2);
  if (matches.length !== 1) throw new Error("unexpected upstream source");
  return { content: content.replace(matches[0], replacement) };
}

const aiRuntimeSource = `import { isLoopbackHostHeader } from "../generated/loopback-host.ts";
interface Options {
\tlocalHostname?: string | null;
}
\t\tconst askSessionAllowed = (req: Request) =>
\t\t\tisLoopbackHostHeader(req.headers.get("host"), options.getServerPort?.(), localHostname);
`;

test("Ask this session accepts local pages and only the owner's tailnet page", () => {
  const patched = patchPlannotatorAIGuard(aiRuntimeSource, { replaceAny });
  assert.ok(
    patched.includes(
      'import { cameThroughTailscale, tailnetAudience } from "../generated/tailnet-audience.ts";',
    ),
  );
  assert.ok(
    patched.includes(
      'import { isServedTailnetHost } from "../generated/inbox/tailnet.ts";',
    ),
  );
  assert.ok(
    patched.includes(
      "getTailnetAccess?: () => { host?: string; owners?: readonly string[] } | undefined;",
    ),
  );
  assert.ok(
    patched.includes(
      "!cameThroughTailscale(req.headers) && isLoopbackHostHeader",
    ),
  );
  assert.ok(
    patched.includes('tailnetAudience(req.headers, access.owners) !== "owner"'),
  );
  assert.ok(
    patched.includes("isServedTailnetHost(host ?? null, servedHost, port)"),
  );
  assert.equal(patchPlannotatorAIGuard(patched, { replaceAny }), patched);
  assert.throws(
    () => patchPlannotatorAIGuard("unknown source", { replaceAny }),
    /unexpected upstream source/,
  );
});

test("tailnet servers pass the published owner gate to the AI bridge", () => {
  const source = `import { createRequestHostGuard } from "./request-host-guard.ts";
interface Server {
\turl: string;
\tstop: () => void;
}
let boundPort: number | undefined;
const plan = await createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort });
const review = await createPiAIRuntime({ getCwd: resolveAgentCwd, sessionBridge: options.sessionBridge, getServerPort: () => boundPort });
const annotate = await createPiAIRuntime({ cwd: sessionRoot(), sessionBridge: options.sessionBridge, getServerPort: () => boundPort, ...(options.liveApp ? { localHostname: null } : {}) });
const requestHostGuard = createRequestHostGuard();
await listenOnPort(server, reusePort ? takeDeniedPlanPort(project, historySlug) : undefined);
boundPort = port;
return {
\turl: buildAdvertisedUrl(port),
\tstop: () => {
\t\tserver.close();
\t},
};
`;
  const patched = patchPlannotatorPlanTailnet(source, { replaceAny });
  assert.equal(
    patched.split("getTailnetAccess: () => tailnetAccess").length - 1,
    3,
  );
  assert.ok(
    patched.includes(
      "let tailnetAccess: { host?: string; owners?: readonly string[] } | undefined;",
    ),
  );
  assert.ok(
    patched.includes(
      "tailnetAccess = { host: tailnetSetup.host, owners: tailnetSetup.owners };",
    ),
  );
  assert.equal(patchPlannotatorPlanTailnet(patched, { replaceAny }), patched);
});
