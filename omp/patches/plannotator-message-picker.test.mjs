import assert from "node:assert/strict";
import { test } from "node:test";
import { patchPlannotatorMessagePicker } from "./plannotator-message-picker.mjs";

function source({ sessionArg = true } = {}) {
  const notifyArg = sessionArg ? ", session" : "";
  return [
    "\tinterface LaunchOptions {",
    "\t\t/** `last` from the tool: skip the assistant message holding this tool call. */",
    "\t\tskipToolCallId?: string;",
    "\t}",
    "",
    "\tasync function launchLastMessage(ctx: ExtensionContext, gate: boolean, options: LaunchOptions = {}): Promise<LaunchResult> {",
    "\t\tif (!planBrowserHtmlAvailable()) {",
    "\t\t\treturn { ok: false, error: \"Annotation UI not available. Run 'bun run build' in the pi-extension directory.\" };",
    "\t\t}",
    "",
    "\t\tcurrentPiSession.update(ctx);",
    "\t\tconst origin = getPiSessionIdentity(ctx);",
    "",
    "\t\t// From the tool: the assistant message calling it is already saved and",
    "\t\t// is the newest; it is not the answer the user wants to annotate.",
    "\t\tconst skipToolCallId = options.skipToolCallId;",
    "\t\tconst skip = skipToolCallId",
    "\t\t\t? (entry: { message?: unknown }) => isAssistantEntryForToolCall(entry, skipToolCallId)",
    "\t\t\t: undefined;",
    "\t\tconst snapshot = await getLastAssistantMessageSnapshot(ctx, skip);",
    "\t\tif (!snapshot) {",
    '\t\t\treturn { ok: false, error: "No assistant message found in session." };',
    "\t\t}",
    "",
    "\t\tconst recent = await getRecentAssistantMessages(ctx, 25, skip);",
    "\t\tconst pickerMessages = recent.length > 1 ? recent : undefined;",
    "",
    '\t\tctx.ui.notify("Opening annotation UI for last message...", "info");',
    "",
    "\t\ttry {",
    `\t\t\tctx.ui.notify(sessionOpenedMessage("Last-message annotation opened", session.url${notifyArg}), "info");`,
    "\t\t}",
    "\t}",
    "",
    '\tpi.registerCommand("plannotator-last", {',
    '\t\tdescription: "Annotate the last assistant message",',
    "\t\thandler: async (args, ctx) => {",
    "\t\t\tconst launched = await launchLastMessage(ctx, gate);",
    '\t\t\tif (!launched.ok) ctx.ui.notify(launched.error, "error");',
    "\t\t},",
    "\t});",
    "",
    "\t// The person closed the Inbox's tab, or asks where it is: open it again",
    '\tpi.registerCommand("plannotator-inbox", {});',
  ].join("\n");
}

test("message picker patch adds /plannotator-message and selected snapshot launch", () => {
  const once = patchPlannotatorMessagePicker(source());
  assert.match(once, /pi\.registerCommand\("plannotator-message"/);
  assert.match(once, /selectedMessageId\?: string;/);
  assert.match(
    once,
    /await findAssistantMessageByEntryId\(ctx, selectedMessageId\)/,
  );
  assert.match(once, /const selected = await ctx\.ui\.select\(/);
  assert.match(
    once,
    /launchLastMessage\(ctx, gate, \{ selectedMessageId: recent\[index\]\.messageId \}\)/,
  );
  assert.match(
    once,
    /sessionOpenedMessage\(selectedMessageId \? "Message annotation opened" : "Last-message annotation opened", session\.url, session\)/,
  );
  assert.equal(patchPlannotatorMessagePicker(once), once);
});

test("message picker patch supports the npm-tree notification variant", () => {
  const once = patchPlannotatorMessagePicker(source({ sessionArg: false }));
  assert.match(
    once,
    /sessionOpenedMessage\(selectedMessageId \? "Message annotation opened" : "Last-message annotation opened", session\.url\)/,
  );
  assert.equal(patchPlannotatorMessagePicker(once), once);
});

test("message picker patch fails closed on source drift", () => {
  const drifted = source().replace(
    "const pickerMessages = recent.length > 1 ? recent : undefined;",
    "const pickerMessages = recent.length >= 1 ? recent : undefined;",
  );
  assert.notEqual(drifted, source());
  assert.throws(() => patchPlannotatorMessagePicker(drifted), /drift/);
});
