import { replaceExactlyOnce } from "./plannotator-setup-goal-tailscale.mjs";

/**
 * Oh My Pi sessions poll as host `pi` (they run Plannotator's Pi
 * extension), with the agent name "Oh My Pi" on the thread's Ask read.
 * Side names its tooltip from the host alone, so an Oh My Pi thread showed
 * "Side chat with Pi". Pass the name through and let `sideButton` and
 * `sideOffWords` name that host "Oh My Pi".
 */
const AGENT_NAME_BEFORE = `function agentName(host: string): string | null {
  if (host === 'claude-code' || host === 'claude' || host === 'claude-app') return 'Claude';
  return INBOX_HOST_NAMES[host] ?? null;
}`;
const AGENT_NAME_AFTER = `function agentName(host: string, named?: string | null): string | null {
  if (host === 'claude-code' || host === 'claude' || host === 'claude-app') return 'Claude';
  if (host === 'pi' && named === INBOX_HOST_NAMES['oh-my-pi']) return named;
  return INBOX_HOST_NAMES[host] ?? null;
}`;

export function patchInboxSideChatOmp({ sideButton, useInboxAsk }) {
  let patchedSideButton = sideButton;
  for (const [before, after, label] of [
    [AGENT_NAME_BEFORE, AGENT_NAME_AFTER, "inbox side chat agent name"],
    [
      "export function sideButtonFor(host: string | null | undefined, session?: string): SideButton {",
      "export function sideButtonFor(host: string | null | undefined, session?: string, named?: string | null): SideButton {",
      "inbox side chat button signature",
    ],
    [
      "  const name = agentName(host);",
      "  const name = agentName(host, named);",
      "inbox side chat button agent name",
    ],
    [
      "export function sideOffWords(reason: InboxAskReason | undefined, host: string | null | undefined): string | null {",
      "export function sideOffWords(reason: InboxAskReason | undefined, host: string | null | undefined, named?: string | null): string | null {",
      "inbox side chat off signature",
    ],
    [
      "  if (reason === 'not_connected') return `${(host && agentName(host)) || 'This agent'} isn't connected to this Inbox`;",
      "  if (reason === 'not_connected') return `${(host && agentName(host, named)) || 'This agent'} isn't connected to this Inbox`;",
      "inbox side chat off agent name",
    ],
  ]) {
    patchedSideButton = replaceExactlyOnce(
      patchedSideButton,
      before,
      after,
      label,
    );
  }

  let patchedUseInboxAsk = useInboxAsk;
  for (const [before, after, label] of [
    [
      "sideOffWords(model?.ask_reason, sideHost)",
      "sideOffWords(model?.ask_reason, sideHost, model?.agent?.name)",
      "inbox side chat off caller",
    ],
    [
      "sideButtonFor(sideHost, model?.agent?.session)",
      "sideButtonFor(sideHost, model?.agent?.session, model?.agent?.name)",
      "inbox side chat button caller",
    ],
    [
      "[sideHost, sideOff, debug, askFor, model?.agent?.session]",
      "[sideHost, sideOff, debug, askFor, model?.agent?.session, model?.agent?.name]",
      "inbox side chat button caller memo dependencies",
    ],
  ]) {
    patchedUseInboxAsk = replaceExactlyOnce(
      patchedUseInboxAsk,
      before,
      after,
      label,
    );
  }

  return { sideButton: patchedSideButton, useInboxAsk: patchedUseInboxAsk };
}
