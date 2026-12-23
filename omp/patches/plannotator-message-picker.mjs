import { replaceExactlyOnce } from "./plannotator-setup-goal-tailscale.mjs";

const OPTION_BEFORE = `\t\t/** \`last\` from the tool: skip the assistant message holding this tool call. */
\t\tskipToolCallId?: string;
\t}`;
const OPTION_AFTER = `\t\t/** \`last\` from the tool: skip the assistant message holding this tool call. */
\t\tskipToolCallId?: string;
\t\t/** \`/plannotator-message\`: annotate the assistant message selected in the picker. */
\t\tselectedMessageId?: string;
\t}`;

const LAUNCH_BEFORE = `\t\tconst skipToolCallId = options.skipToolCallId;
\t\tconst skip = skipToolCallId
\t\t\t? (entry: { message?: unknown }) => isAssistantEntryForToolCall(entry, skipToolCallId)
\t\t\t: undefined;
\t\tconst snapshot = await getLastAssistantMessageSnapshot(ctx, skip);
\t\tif (!snapshot) {
\t\t\treturn { ok: false, error: "No assistant message found in session." };
\t\t}

\t\tconst recent = await getRecentAssistantMessages(ctx, 25, skip);
\t\tconst pickerMessages = recent.length > 1 ? recent : undefined;

\t\tctx.ui.notify("Opening annotation UI for last message...", "info");`;
const LAUNCH_AFTER = `\t\tconst skipToolCallId = options.skipToolCallId;
\t\tconst skip = skipToolCallId
\t\t\t? (entry: { message?: unknown }) => isAssistantEntryForToolCall(entry, skipToolCallId)
\t\t\t: undefined;
\t\tconst recent = await getRecentAssistantMessages(ctx, 25, skip);
\t\tconst selectedMessageId = options.selectedMessageId;
\t\tconst snapshot = selectedMessageId
\t\t\t? await findAssistantMessageByEntryId(ctx, selectedMessageId)
\t\t\t: await getLastAssistantMessageSnapshot(ctx, skip);
\t\tif (!snapshot) {
\t\t\treturn { ok: false, error: selectedMessageId ? "Selected assistant message was not found in session." : "No assistant message found in session." };
\t\t}
\t\tconst pickerMessages = !selectedMessageId && recent.length > 1 ? recent : undefined;

\t\tctx.ui.notify(selectedMessageId ? "Opening annotation UI for selected message..." : "Opening annotation UI for last message...", "info");`;

const NOTIFY_BEFORE = `\t\t\tctx.ui.notify(sessionOpenedMessage("Last-message annotation opened", session.url), "info");`;
const NOTIFY_AFTER = `\t\t\tctx.ui.notify(sessionOpenedMessage(selectedMessageId ? "Message annotation opened" : "Last-message annotation opened", session.url), "info");`;
const NOTIFY_WITH_SESSION_BEFORE = `\t\t\tctx.ui.notify(sessionOpenedMessage("Last-message annotation opened", session.url, session), "info");`;
const NOTIFY_WITH_SESSION_AFTER = `\t\t\tctx.ui.notify(sessionOpenedMessage(selectedMessageId ? "Message annotation opened" : "Last-message annotation opened", session.url, session), "info");`;

const INBOX_ANCHOR = `\t// The person closed the Inbox's tab, or asks where it is: open it again`;
const COMMAND_BLOCK = `\tpi.registerCommand("plannotator-message", {
\t\tdescription: "Choose an assistant message to annotate",
\t\thandler: async (args, ctx) => {
\t\t\ttry {
\t\t\t\tconst recent = await getRecentAssistantMessages(ctx, 25);
\t\t\t\tif (recent.length === 0) {
\t\t\t\t\tctx.ui.notify("No assistant messages found in session.", "error");
\t\t\t\t\treturn;
\t\t\t\t}
\t\t\t\tconst preview = (text: string) => {
\t\t\t\t\tconst flat = text.replace(/\\s+/g, " ").trim();
\t\t\t\t\treturn flat.length > 90 ? \`\${flat.slice(0, 89).trimEnd()}…\` : flat;
\t\t\t\t};
\t\t\t\tconst labels = recent.map((message, index) => \`\${index + 1}. \${preview(message.text)}\`);
\t\t\t\tconst selected = await ctx.ui.select("Choose an assistant message to annotate:", labels);
\t\t\t\tconst index = selected === undefined ? -1 : labels.indexOf(selected);
\t\t\t\tif (index < 0) return;
\t\t\t\tconst { parseAnnotateArgs } = await importFresh(() => import("./generated/annotate-args.ts"));
\t\t\t\tconst { gate } = parseAnnotateArgs(args ?? "");
\t\t\t\tconst launched = await launchLastMessage(ctx, gate, { selectedMessageId: recent[index].messageId });
\t\t\t\tif (!launched.ok) ctx.ui.notify(launched.error, "error");
\t\t\t} catch (err) {
\t\t\t\tif (!isPlannotatorUpdatedError(err)) throw err;
\t\t\t\tctx.ui.notify(err.message, "error");
\t\t\t}
\t\t},
\t});

${INBOX_ANCHOR}`;

function patchNotification(content) {
  const pairs = [
    [NOTIFY_BEFORE, NOTIFY_AFTER],
    [NOTIFY_WITH_SESSION_BEFORE, NOTIFY_WITH_SESSION_AFTER],
  ];
  if (pairs.some(([, after]) => content.includes(after))) return content;
  const matches = pairs.filter(([before]) => content.includes(before));
  if (matches.length !== 1) {
    throw new Error(
      `Plannotator message picker patch drift at opened notification; found ${matches.length} variants.`,
    );
  }
  return content.replace(matches[0][0], () => matches[0][1]);
}

export function patchPlannotatorMessagePicker(source) {
  let out = replaceExactlyOnce(
    source,
    OPTION_BEFORE,
    OPTION_AFTER,
    "message picker launch option",
  );
  out = replaceExactlyOnce(
    out,
    LAUNCH_BEFORE,
    LAUNCH_AFTER,
    "message picker selected snapshot",
  );
  out = patchNotification(out);
  return replaceExactlyOnce(
    out,
    INBOX_ANCHOR,
    COMMAND_BLOCK,
    "message picker command",
  );
}
