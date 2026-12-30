#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { patchSetupGoalTailnetSources } from "./patches/plannotator-setup-goal-tailscale.mjs";
import { patchInboxSidebarRestart } from "./patches/plannotator-inbox-sidebar-restart.mjs";
import { patchInboxUpdateChecksOff } from "./patches/plannotator-inbox-update-checks-off.mjs";
import { patchInboxSideChatOmp } from "./patches/plannotator-side-chat-omp.mjs";
import {
  FAVICON_NEW_FILES,
  FAVICON_RESTORED_FILES,
  FAVICON_SOURCE_HASHES,
  patchPlannotatorFavicon,
} from "./patches/plannotator-favicon.mjs";

export const VERSION = "0.29.61";
export const SOURCE_COMMIT = "93b5069b9bb8d77d2eaa673baf4a5dc3c8a5f5ea";
export const ARCHIVE_SHA256 =
  "5b4a7c318ff449d5a91fdeaa7c53b3511d666e2530a46bfd881836e502b32169";
export const SOURCE_HASHES = {
  "packages/ui/components/inbox-thread/icons.tsx":
    "83d287296a2c26cb2c1af9676077701e4b730053f2c8b2c09a4be44ee6fd7f87",
  "apps/hook/server/index.ts":
    "e3c07543f0261a54501d4bb89a578782e59df0bab7a8fe0bad62bdc229766384",
  "packages/server/goal-setup.ts":
    "7f7434518750a7674df49528bb384c930850802212844cda4121ded1a2afe306",
  "packages/server/inbox-updates.ts":
    "4fcb9d561628676f9c8c108b6fb74e54597b5275ee7cbb8dae95ec70d4bc8466",
  "packages/inbox/components/Sidebar.tsx":
    "ab115318f9cd3ab051fadbd2ecb3b17ce9c7adbf15c138998166d1ed90a644b8",
  "packages/inbox/ask/sideButton.tsx":
    "8164ee3fc4f9f006942498fc2834d45b240aebaa68ab53aede6add4ec105126d",
  "packages/inbox/ask/useInboxAsk.tsx":
    "950853cc9ffac5ff6395dc4b96143da1efc433d178c87dd22a1d09351ea0a2d8",
};
export const CACHE = path.join(
  os.homedir(),
  ".cache/plannotator-source",
  `v${VERSION}`,
);
export const CANDIDATE = path.join(
  CACHE,
  "plannotator-setup-goal-darwin-arm64",
);
export const sha256 = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");
const sourceRoot = path.join(CACHE, "src");
const run = (args, cwd = sourceRoot, env = process.env) =>
  execFileSync(args[0], args.slice(1), { cwd, env, stdio: "inherit" });

export function verifyExecutable(executable) {
  const version = execFileSync(executable, ["--version"], {
    encoding: "utf8",
  }).trim();
  if (version !== `plannotator ${VERSION}`)
    throw new Error(
      `${executable} version mismatch: expected plannotator ${VERSION}, got ${version}`,
    );
  const probe = spawnSync(
    executable,
    [
      "setup-goal",
      "interview",
      path.join(os.tmpdir(), `missing-plannotator-bundle-${process.pid}.json`),
      "--tailscale",
    ],
    { encoding: "utf8" },
  );
  const output = `${probe.stdout ?? ""}\n${probe.stderr ?? ""}`;
  if (
    probe.error ||
    probe.status !== 1 ||
    !output.includes("Failed to load goal setup bundle:") ||
    output.includes("--tailscale is only supported with:")
  )
    throw new Error(
      `${executable} is missing the setup-goal --tailscale patch: ${output.trim() || probe.error?.message || `exit ${probe.status}`}`,
    );
  return `Verified plannotator ${VERSION} setup-goal --tailscale: ${executable}`;
}

export function isOlderVersion(installed, target) {
  const versions = [installed, target].map((version) =>
    /^\d+\.\d+\.\d+$/.test(version) ? version.split(".").map(Number) : null,
  );
  if (versions.some((version) => !version)) return false;
  for (let i = 0; i < 3; i++) {
    if (versions[0][i] !== versions[1][i])
      return versions[0][i] < versions[1][i];
  }
  return false;
}
async function verifyInstalled(executable) {
  console.log(verifyExecutable(executable));
}

export function verifiedPatch(cli, goalSetup, sidebar) {
  for (const [name, current] of Object.entries({
    "apps/hook/server/index.ts": cli,
    "packages/server/goal-setup.ts": goalSetup,
    ...(sidebar === undefined
      ? {}
      : { "packages/inbox/components/Sidebar.tsx": sidebar }),
  })) {
    if (sha256(current) !== SOURCE_HASHES[name]) {
      throw new Error(`Source drift at ${name}; refusing to build.`);
    }
  }
  const result = patchSetupGoalTailnetSources({ cli, goalSetup });
  return sidebar === undefined
    ? result
    : { ...result, sidebar: patchInboxSidebarRestart(sidebar) };
}

async function prepare() {
  await mkdir(CACHE, { recursive: true });
  const archive = path.join(CACHE, "source.tar.gz");
  try {
    await readFile(archive);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const response = await fetch(
      `https://codeload.github.com/backnotprop/plannotator/tar.gz/refs/tags/v${VERSION}`,
    );
    if (!response.ok)
      throw new Error(`Source download failed: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== ARCHIVE_SHA256)
      throw new Error("Downloaded source archive drift.");
    await writeFile(archive, bytes, { flag: "wx" });
  }
  if (sha256(await readFile(archive)) !== ARCHIVE_SHA256)
    throw new Error("Source archive checksum mismatch.");
  const manifest = path.join(sourceRoot, "package.json");
  try {
    await readFile(manifest);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await mkdir(sourceRoot, { recursive: true });
    run(
      ["tar", "-xzf", archive, "--strip-components=1", "-C", sourceRoot],
      CACHE,
    );
  }
  if (JSON.parse(await readFile(manifest, "utf8")).version !== VERSION)
    throw new Error("Source version drift.");
  const cliPath = path.join(sourceRoot, "apps/hook/server/index.ts");
  const goalPath = path.join(sourceRoot, "packages/server/goal-setup.ts");
  const sidebarPath = path.join(
    sourceRoot,
    "packages/inbox/components/Sidebar.tsx",
  );
  const sideButtonPath = path.join(
    sourceRoot,
    "packages/inbox/ask/sideButton.tsx",
  );
  const useInboxAskPath = path.join(
    sourceRoot,
    "packages/inbox/ask/useInboxAsk.tsx",
  );
  const original = (name) =>
    execFileSync("tar", ["-xOf", archive, `plannotator-${VERSION}/${name}`], {
      encoding: "utf8",
    });
  const marksPath = "packages/ui/components/inbox-thread/icons.tsx";
  const marks = original(marksPath);
  const pristineCli = original("apps/hook/server/index.ts");
  const pristineGoal = original("packages/server/goal-setup.ts");
  const pristineSidebar = original("packages/inbox/components/Sidebar.tsx");
  const pristineSideButton = original("packages/inbox/ask/sideButton.tsx");
  const pristineUseInboxAsk = original("packages/inbox/ask/useInboxAsk.tsx");
  const pristineInboxUpdates = original("packages/server/inbox-updates.ts");
  for (const [name, current] of Object.entries({
    [marksPath]: marks,
    "packages/inbox/ask/sideButton.tsx": pristineSideButton,
    "packages/inbox/ask/useInboxAsk.tsx": pristineUseInboxAsk,
    "packages/server/inbox-updates.ts": pristineInboxUpdates,
  })) {
    if (sha256(current) !== SOURCE_HASHES[name]) {
      throw new Error(`Source drift at ${name}; refusing to build.`);
    }
  }
  const sideChat = patchInboxSideChatOmp({
    sideButton: pristineSideButton,
    useInboxAsk: pristineUseInboxAsk,
  });
  const inboxUpdates = patchInboxUpdateChecksOff(pristineInboxUpdates);
  const result = verifiedPatch(pristineCli, pristineGoal, pristineSidebar);
  const faviconSources = {};
  for (const name of Object.keys(FAVICON_SOURCE_HASHES)) {
    const content = original(name);
    if (sha256(content) !== FAVICON_SOURCE_HASHES[name]) {
      throw new Error(`Source drift at ${name}; refusing to build.`);
    }
    faviconSources[name] = content;
  }
  faviconSources["packages/server/goal-setup.ts"] = result.goalSetup;
  const faviconPatched = patchPlannotatorFavicon(faviconSources);
  const faviconAsset = (name) =>
    readFile(
      new URL(`./patches/plannotator-favicon/${name}`, import.meta.url),
      "utf8",
    );
  // Pi and Oh My Pi share the OMP mark.
  const ompMarks = marks
    .replace(" PiIcon,", "")
    .replace("      return <PiIcon />;\n", "");
  if (!ompMarks.includes("case 'pi':\n    case 'oh-my-pi':"))
    throw new Error("Pi mark patch did not apply");
  const writes = [
    {
      rel: marksPath,
      file: path.join(sourceRoot, marksPath),
      allowed: [marks, ompMarks],
      after: ompMarks,
    },
    {
      rel: "apps/hook/server/index.ts",
      file: cliPath,
      allowed: [pristineCli, result.cli],
      after: result.cli,
    },
    {
      rel: "packages/server/goal-setup.ts",
      file: goalPath,
      allowed: [
        pristineGoal,
        result.goalSetup,
        faviconPatched["packages/server/goal-setup.ts"],
      ],
      after: faviconPatched["packages/server/goal-setup.ts"],
    },
    {
      rel: "packages/inbox/components/Sidebar.tsx",
      file: sidebarPath,
      allowed: [pristineSidebar, result.sidebar],
      after: result.sidebar,
    },
    {
      rel: "packages/server/inbox-updates.ts",
      file: path.join(sourceRoot, "packages/server/inbox-updates.ts"),
      allowed: [pristineInboxUpdates, inboxUpdates],
      after: inboxUpdates,
    },
    {
      rel: "packages/inbox/ask/sideButton.tsx",
      file: sideButtonPath,
      allowed: [pristineSideButton, sideChat.sideButton],
      after: sideChat.sideButton,
    },
    {
      rel: "packages/inbox/ask/useInboxAsk.tsx",
      file: useInboxAskPath,
      allowed: [pristineUseInboxAsk, sideChat.useInboxAsk],
      after: sideChat.useInboxAsk,
    },
  ];
  for (const name of Object.keys(faviconSources)) {
    if (name === "packages/server/goal-setup.ts") continue;
    if (name in FAVICON_RESTORED_FILES) continue;
    writes.push({
      rel: name,
      file: path.join(sourceRoot, name),
      allowed: [faviconSources[name], faviconPatched[name]],
      after: faviconPatched[name],
    });
  }
  for (const [name, asset] of Object.entries(FAVICON_RESTORED_FILES)) {
    const after = await faviconAsset(asset);
    writes.push({
      rel: name,
      file: path.join(sourceRoot, name),
      allowed: [faviconSources[name], after],
      after,
    });
  }
  for (const [name, asset] of Object.entries(FAVICON_NEW_FILES)) {
    writes.push({
      rel: name,
      file: path.join(sourceRoot, name),
      allowed: null,
      after: await faviconAsset(asset),
    });
  }
  for (const { rel, file, allowed, after } of writes) {
    let current = null;
    try {
      current = await readFile(file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (allowed === null) {
      if (current !== null && current !== after)
        throw new Error(
          `Cached source drift at ${rel}; refusing to overwrite.`,
        );
    } else if (current !== null && !allowed.includes(current)) {
      throw new Error(`Cached source drift at ${rel}; refusing to overwrite.`);
    }
    if (current !== after) await writeFile(file, after);
  }
  console.log(
    `Prepared Plannotator ${VERSION} (${SOURCE_COMMIT}) in ${sourceRoot}`,
  );
}

async function build() {
  if (process.platform !== "darwin" || process.arch !== "arm64")
    throw new Error("This local build targets darwin-arm64 only.");
  if (
    execFileSync("bun", ["--version"], { encoding: "utf8" }).trim() !== "1.4.4"
  )
    throw new Error("Pinned upstream build requires Bun 1.4.4.");
  await prepare();
  run(["bun", "install", "--frozen-lockfile"]);
  run([
    "bun",
    "test",
    "packages/server/goal-setup.test.ts",
    "apps/hook/server/cli.test.ts",
    "packages/server/tailscale-serve.test.ts",
  ]);
  run(["bun", "run", "build:review"]);
  run(["bun", "run", "build:hook"]);
  run([
    "bun",
    "build",
    "apps/hook/server/index.ts",
    "--compile",
    "--no-compile-autoload-bunfig",
    "--target=bun-darwin-arm64",
    "--define",
    `__CLI_VERSION__=${JSON.stringify(VERSION)}`,
    "--outfile",
    CANDIDATE,
  ]);
  console.log(verifyExecutable(CANDIDATE));
  console.log(`Candidate only, not installed: ${CANDIDATE}`);
}

export async function pruneBuildArtifacts(
  executable,
  cacheRoot = path.dirname(CACHE),
) {
  console.log(verifyExecutable(executable));
  const entries = await readdir(cacheRoot, { withFileTypes: true });
  const older = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^v\d+\.\d+\.\d+$/.test(entry.name) &&
        isOlderVersion(entry.name.slice(1), VERSION),
    )
    .sort((a, b) =>
      isOlderVersion(a.name.slice(1), b.name.slice(1)) ? 1 : -1,
    );
  const bin = path.dirname(executable);
  const prefix = `${path.basename(executable)}.before-setup-goal-`;
  const backups = await Promise.all(
    (await readdir(bin, { withFileTypes: true }))
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.startsWith(prefix) &&
          /^[a-f0-9]{12}$/.test(entry.name.slice(prefix.length)),
      )
      .map(async (entry) => ({
        path: path.join(bin, entry.name),
        modified: (await stat(path.join(bin, entry.name))).mtimeMs,
      })),
  );
  backups.sort(
    (a, b) => b.modified - a.modified || a.path.localeCompare(b.path),
  );
  const obsolete = [
    ...older.slice(1).map((entry) => ({
      path: path.join(cacheRoot, entry.name),
      directory: true,
    })),
    ...backups.slice(2),
    ...entries
      .filter(
        (entry) =>
          entry.isDirectory() &&
          (entry.name === `v${VERSION}` || entry.name === older[0]?.name),
      )
      .map((entry) => ({
        path: path.join(cacheRoot, entry.name, "src", "node_modules"),
        probePath: path.join(cacheRoot, entry.name, "src"),
        directory: true,
        optional: true,
      })),
  ];
  for (const entry of obsolete) {
    if (entry.optional) {
      try {
        const source = await lstat(entry.probePath);
        const dependencies = await lstat(entry.path);
        if (!source.isDirectory() || !dependencies.isDirectory()) continue;
      } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }
    }
    const probe = spawnSync(
      "lsof",
      ["-t", ...(entry.directory ? ["+D"] : []), entry.probePath ?? entry.path],
      { encoding: "utf8" },
    );
    // macOS lsof +D can list active PIDs and still exit with status 1.
    if (probe.stdout?.trim()) {
      console.log(`Kept in-use build artifact: ${entry.path}`);
      continue;
    }
    if (probe.error || probe.status !== 1 || probe.stderr.trim())
      throw new Error(
        `Cannot check build artifact usage: ${entry.path}: ${probe.error?.message ?? probe.stderr}`,
      );
    await rm(entry.path, { recursive: !!entry.directory });
    console.log(`Removed old build artifact: ${entry.path}`);
  }
}

async function install(expectedHash) {
  if (!/^[a-f0-9]{64}$/.test(expectedHash ?? ""))
    throw new Error("Install requires the verified candidate SHA-256.");
  const bytes = await readFile(CANDIDATE);
  if (sha256(bytes) !== expectedHash)
    throw new Error("Candidate changed after verification.");
  const target = path.join(os.homedir(), ".local/bin/plannotator");
  const old = await readFile(target);
  if (sha256(old) === expectedHash) {
    await pruneBuildArtifacts(target);
    console.log("Already installed; unchanged.");
    return;
  }
  const currentVersion = /^plannotator (\d+\.\d+\.\d+)$/.exec(
    execFileSync(target, ["--version"], { encoding: "utf8" }).trim(),
  )?.[1];
  if (
    currentVersion !== VERSION &&
    (!currentVersion || !isOlderVersion(currentVersion, VERSION))
  )
    throw new Error(
      `Installed CLI version drift (${currentVersion ?? "unknown"}); refusing replacement with ${VERSION}.`,
    );
  const backup = `${target}.before-setup-goal-${sha256(old).slice(0, 12)}`;
  try {
    await writeFile(backup, old, { flag: "wx", mode: 0o755 });
  } catch (error) {
    if (
      error.code !== "EEXIST" ||
      sha256(await readFile(backup)) !== sha256(old)
    )
      throw error;
  }
  await utimes(backup, new Date(), new Date());
  const temporary = `${target}.setup-goal-${process.pid}`;
  await copyFile(CANDIDATE, temporary);
  await chmod(temporary, 0o755);
  await rename(temporary, target);
  await pruneBuildArtifacts(target);
  console.log(`Installed ${expectedHash}; rollback binary: ${backup}`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    if (process.argv[2] === "prepare") await prepare();
    else if (process.argv[2] === "build") await build();
    else if (process.argv[2] === "install") await install(process.argv[3]);
    else if (process.argv[2] === "prune") {
      if (!process.argv[3])
        throw new Error(
          "Prune requires the executable resolved by command -v.",
        );
      await pruneBuildArtifacts(process.argv[3]);
    } else if (process.argv[2] === "verify") {
      if (!process.argv[3])
        throw new Error(
          "Verify requires the executable resolved by command -v.",
        );
      await verifyInstalled(process.argv[3]);
    } else
      throw new Error(
        `Usage: node ${fileURLToPath(import.meta.url)} prepare|build|install <verified-sha256>|verify <resolved-executable>|prune <resolved-executable>`,
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
