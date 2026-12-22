import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import {
  CACHE,
  SOURCE_HASHES,
  VERSION,
  sha256,
} from "../build-plannotator-setup-goal.mjs";
import { patchInboxUpdateChecksOff } from "./plannotator-inbox-update-checks-off.mjs";

const inboxUpdates = execFileSync(
  "tar",
  [
    "-xOf",
    path.join(CACHE, "source.tar.gz"),
    `plannotator-${VERSION}/packages/server/inbox-updates.ts`,
  ],
  { encoding: "utf8" },
);

test("pinned inbox-updates source matches its hash", () => {
  assert.equal(
    sha256(inboxUpdates),
    SOURCE_HASHES["packages/server/inbox-updates.ts"],
  );
});

test("update checks off patch hides the cached release and is idempotent", () => {
  const once = patchInboxUpdateChecksOff(inboxUpdates);
  assert.ok(once.includes("if (!checksOn()) delete state.latestRelease;"));
  assert.equal(patchInboxUpdateChecksOff(once), once);
});

test("update checks off patch fails closed on source drift", () => {
  const drifted = inboxUpdates.replace(
    "    return deriveInboxUpdate({\n      current: options.version,",
    "    return deriveInboxUpdate({\n      current: options.version + '',",
  );
  assert.notEqual(drifted, inboxUpdates);
  assert.throws(() => patchInboxUpdateChecksOff(drifted), /drift/);
});
