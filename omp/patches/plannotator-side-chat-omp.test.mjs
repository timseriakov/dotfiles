import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { CACHE, VERSION } from "../build-plannotator-setup-goal.mjs";
import { patchInboxSideChatOmp } from "./plannotator-side-chat-omp.mjs";

const readSource = (rel) =>
  execFileSync(
    "tar",
    [
      "-xOf",
      path.join(CACHE, "source.tar.gz"),
      `plannotator-${VERSION}/${rel}`,
    ],
    { encoding: "utf8" },
  );

const sideButton = readSource("packages/inbox/ask/sideButton.tsx");
const useInboxAsk = readSource("packages/inbox/ask/useInboxAsk.tsx");

test("side chat patch names Oh My Pi sessions and is idempotent", () => {
  const patched = patchInboxSideChatOmp({ sideButton, useInboxAsk });
  assert.match(
    patched.sideButton,
    /function agentName\(host: string, named\?: string \| null\)/,
  );
  assert.match(
    patched.sideButton,
    /host === 'pi' && named === INBOX_HOST_NAMES\['oh-my-pi'\]/,
  );
  assert.match(
    patched.sideButton,
    /sideButtonFor\(host: string \| null \| undefined, session\?: string, named\?: string \| null\)/,
  );
  assert.match(
    patched.sideButton,
    /sideOffWords\(reason: InboxAskReason \| undefined, host: string \| null \| undefined, named\?: string \| null\)/,
  );
  assert.ok(
    patched.useInboxAsk.includes(
      "sideButtonFor(sideHost, model?.agent?.session, model?.agent?.name)",
    ),
  );
  assert.ok(
    patched.useInboxAsk.includes(
      "sideOffWords(model?.ask_reason, sideHost, model?.agent?.name)",
    ),
  );
  assert.ok(
    patched.useInboxAsk.includes(
      "[sideHost, sideOff, debug, askFor, model?.agent?.session, model?.agent?.name]",
    ),
  );
  const again = patchInboxSideChatOmp(patched);
  assert.equal(again.sideButton, patched.sideButton);
  assert.equal(again.useInboxAsk, patched.useInboxAsk);
});

test("side chat patch fails closed on source drift", () => {
  assert.throws(
    () =>
      patchInboxSideChatOmp({
        sideButton: sideButton.replace(
          "function agentName(host: string)",
          "function agentName(host: unknown)",
        ),
        useInboxAsk,
      }),
    /drift/,
  );
  assert.throws(
    () =>
      patchInboxSideChatOmp({
        sideButton,
        useInboxAsk: useInboxAsk.replace(
          "sideButtonFor(sideHost, model?.agent?.session)",
          "sideButtonFor(sideHost)",
        ),
      }),
    /drift/,
  );
});
