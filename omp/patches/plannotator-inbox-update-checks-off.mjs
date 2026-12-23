import { replaceExactlyOnce } from "./plannotator-setup-goal-tailscale.mjs";

/**
 * With update checks off, a release cached by an explicit `update --check`
 * stays in update-state.json and upstream still offers it ("Update to X").
 * Keep the Inbox silent until checks are turned on again.
 */
const COMPUTE_BEFORE = `    return deriveInboxUpdate({
      current: options.version,
      onDisk,
      managed: isManaged(),
      lockHeld: isUpdateLockHeld(options.dataDir),
      state: readUpdateState(options.dataDir),
      result: readAutoUpdateResult(options.dataDir),
      now: now(),
      staged: stagingAllowed() ? (readStaged(options.dataDir)?.manifest.version ?? null) : null,
    });`;
const COMPUTE_AFTER = `    const state = readUpdateState(options.dataDir);
    // local patch: with update checks off, an explicitly checked release is not offered.
    if (!checksOn()) delete state.latestRelease;
    return deriveInboxUpdate({
      current: options.version,
      onDisk,
      managed: isManaged(),
      lockHeld: isUpdateLockHeld(options.dataDir),
      state,
      result: readAutoUpdateResult(options.dataDir),
      now: now(),
      staged: stagingAllowed() ? (readStaged(options.dataDir)?.manifest.version ?? null) : null,
    });`;

export function patchInboxUpdateChecksOff(inboxUpdates) {
  return replaceExactlyOnce(
    inboxUpdates,
    COMPUTE_BEFORE,
    COMPUTE_AFTER,
    "inbox update checks off",
  );
}
