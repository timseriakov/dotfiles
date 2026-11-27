import assert from "node:assert/strict";
import { test } from "node:test";
import {
  patchPlannotatorInboxBranch,
  patchPlannotatorPhaseBranch,
} from "./plannotator.mjs";

function replaceAny(content, alternatives, replacement) {
  if (content.includes(replacement)) return { content };
  const matches = alternatives.filter((old) => content.split(old).length === 2);
  if (matches.length !== 1) throw new Error("unexpected upstream source");
  return { content: content.replace(matches[0], replacement) };
}

const source = `function onInboxSessionChange(pi, update) {
\tpi.on("session_start", update);
\tif (detectPiHost(pi) === "oh-my-pi") pi.on("session_switch", update);
}`;

test("OMP branch refreshes both Inbox subscribers; other hosts remain unchanged", () => {
  const patched = patchPlannotatorInboxBranch(source, { replaceAny });
  assert.equal(patchPlannotatorInboxBranch(patched, { replaceAny }), patched);
  assert.throws(() =>
    patchPlannotatorInboxBranch("unknown source", { replaceAny }),
  );
  for (const host of ["oh-my-pi", "pi"]) {
    const handlers = {};
    const pi = {
      on: (event, handler) => (handlers[event] ??= []).push(handler),
    };
    const register = new Function(
      "detectPiHost",
      `${patched}; return onInboxSessionChange`,
    )(() => host);
    let claim, wake;
    register(pi, (_event, ctx) => {
      claim = ctx.id;
    });
    register(pi, (_event, ctx) => {
      wake = ctx.id;
    });
    for (const event of [
      "session_start",
      ...(host === "oh-my-pi" ? ["session_switch", "session_branch"] : []),
    ]) {
      for (const handler of handlers[event]) handler({}, { id: event });
      assert.equal(claim, event);
      assert.equal(wake, event);
    }
    if (host === "pi")
      assert.deepEqual(Object.keys(handlers), ["session_start"]);
  }
});

test("OMP switch and branch share phase resynchronization", () => {
  const input = `\tif (piHost === "oh-my-pi") pi.on("session_switch" as "session_start", async (_event, ctx) => {\n\t\tawait resyncPhaseFromSession(ctx, { phaseWhenUnrecorded: "idle", warnOnPlanning: true });\n\t});`;
  const patched = patchPlannotatorPhaseBranch(input, { replaceAny });
  assert.equal(patchPlannotatorPhaseBranch(patched, { replaceAny }), patched);
  assert.match(
    patched,
    /pi\.on\("session_switch" as "session_start", onOmpSessionChange\)/,
  );
  assert.match(
    patched,
    /pi\.on\("session_branch" as "session_start", onOmpSessionChange\)/,
  );
});
