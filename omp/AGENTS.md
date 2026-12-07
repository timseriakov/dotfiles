# Repository Guidelines

## Project Overview

This directory is the dotfiles-owned customization layer for Oh My Pi (OMP), not the upstream OMP source tree. It stores the live OMP agent config, local extensions/commands/themes, and monkey-patch scripts that are reapplied after OMP package updates.

Source of truth:

```text
/Users/tim/dev/dotfiles/omp/agent -> ~/.omp/agent
```

Edit OMP config in this repo. Do not edit linked live config in place under `~/.omp/agent`.

## Architecture & Data Flow

- `agent/` contains OMP runtime configuration loaded by the installed `omp` CLI.
- `agent/settings.json` tells OMP which npm plugin packages to load, including Plannotator, Engram, side-chat, and MCP adapter packages.
- `agent/mcp.json` configures MCP servers such as Engram and Dayflow.
- `agent/models.yml` defines OmniRoute/Zen model providers and model aliases consumed by OMP.
- `agent/commands/*/index.ts` exports OMP custom slash commands.
- `agent/extensions/*.ts` exports OMP extension hooks that receive an `ExtensionAPI`/`pi` object and subscribe to events or call `pi.exec`.
- `patches/*.mjs` contains small patch factories for installed OMP, `pi-tui`, `pi-ai`, and plugin files.
- `apply-omp-monkey-patches.mjs` orchestrates all OMP patch routes, runtime-state symlinks, plugin patching, and bundled CLI rebuild.
- `apply-backpass-omp-patches.mjs` patches the installed Backpass package so Backpass can analyze through `omp acp` via `acpx`.

Patch flow after an OMP update:

```text
installed OMP package source
  -> apply-omp-monkey-patches.mjs
  -> patched installed source + rebuilt dist/cli.js
  -> omp runtime behavior
```

Backpass flow:

```text
backpass analyze
  -> installed Backpass harness
  -> acpx --agent "omp acp" prompt -s <session> --file <prompt>
  -> OMP ACP session
```

## Key Directories

- `agent/` — OMP config, models, MCP config, commands, extensions, themes, and linked runtime entry point.
- `agent/commands/backpass/` — `/backpass`, `/bp`, `/бп`; runs Backpass and asks OMP to summarize the result.
- `agent/commands/c/` — `/c` and `/с`; expands to the user-facing commit prompt.
- `agent/extensions/` — local OMP hooks: Atuin integration, rename helper, DCG guard, Wakatime heartbeat, Workmux status.
- `agent/themes/` — `starship-nord.json`, the minimal Nord/Starship-like OMP theme.
- `agent/npm/` — local npm dependency install for OMP extension packages; package files are ignored unless force-added intentionally.
- `patches/` — version-sensitive patch modules grouped by subsystem: status line, UI components, input/session, TUI/editor/terminal, commands runtime, Plannotator, side-chat, and routes.
- `agent/tmp/`, `agent/agent.db*`, `agent/history.db*`, `agent/sessions`, `agent/blobs` — runtime state paths; preserve/move via symlinks, never delete as cleanup.

## Development Commands

Run from `/Users/tim/dev/dotfiles/omp` unless noted.

```fish
# Reapply local patches after an OMP update
node apply-omp-monkey-patches.mjs

# Patch installed Backpass integration with OMP/acpx
node apply-backpass-omp-patches.mjs

# Syntax-check patch scripts
node --check apply-omp-monkey-patches.mjs
node --check apply-backpass-omp-patches.mjs
node --check patches/status-line.mjs

# Smoke-test OMP through fish so env vars are loaded
fish -lc 'timeout 45s omp --no-session -p "Ответь одним словом: ok"'

# Check Backpass integration
backpass status
backpass analyze --max-transcripts 1 --jobs 1

# Update Plannotator in the local agent npm tree (same dir as omp/agent/npm, via the ~/.omp/agent symlink)
npm --prefix ~/.omp/agent/npm install @plannotator/pi-extension@latest

# Update the live OMP plugin install too
npm --prefix ~/.omp/plugins pkg set 'dependencies.@plannotator/pi-extension=<version>'
npm --prefix ~/.omp/plugins install
node apply-omp-monkey-patches.mjs
```

OMP update workflow:

```fish
omp --version
omp update
node apply-omp-monkey-patches.mjs
omp --version
fish -lc 'timeout 45s omp --no-session -p "ok"'
```

Since 19.0.0 `omp update` can replace the launcher with a standalone binary at `~/.bun/bin/omp`. That binary bundles its own source, so `apply-omp-monkey-patches.mjs` still patches the old npm package while the running `omp` ignores every local patch. After such an update, move the binary aside, install the matching npm package, and point the launcher back at it before reapplying patches:

```fish
mv ~/.bun/bin/omp ~/.bun/bin/omp.standalone-<version>
bun add -g @oh-my-pi/pi-coding-agent@<version>
ln -sfn ../install/global/node_modules/@oh-my-pi/pi-coding-agent/dist/cli.js ~/.bun/bin/omp
node apply-omp-monkey-patches.mjs
```

Custom themes are validated strictly: when a required `colors.*` token is missing, OMP silently falls back to the built-in default theme (bright palette, Nerd Font folder icon) while `omp theme list` still names the theme. 19.0.0 also derives subagent name colours from ANSI slots and the accent hue unless the theme declares `subagent1`–`subagent6`; declare them for a controlled palette. When colors look wrong after an update, import `validateThemeJson` from `@oh-my-pi/pi-tui/src/theme/schema-validation.ts` and validate both `starship-nord*.json` files before blaming the patches.

Standalone Plannotator CLI (separate from the npm extensions):

```fish
# The repository patch orchestrator also persists autoUpdate=false in ~/.plannotator/config.json.
node apply-omp-monkey-patches.mjs
set -l plannotator_cli (command -v plannotator)
node build-plannotator-setup-goal.mjs verify $plannotator_cli
# Future releases: inspect native equivalence, advance pinned version/commit/archive/source hashes, then:
node build-plannotator-setup-goal.mjs prepare
node build-plannotator-setup-goal.mjs build
shasum -a 256 ~/.cache/plannotator-source/<pinned-version>/plannotator-setup-goal-darwin-arm64
node build-plannotator-setup-goal.mjs install <verified-sha256>
node build-plannotator-setup-goal.mjs verify (command -v plannotator)
```

Do not run `plannotator update` for this standalone binary: native auto-update and the manual updater install the upstream executable without the local `setup-goal --tailscale` patch. The builder is intentionally pinned and rejects source drift; update the pin only after verifying upstream behavior, then build, hash-check, install through the backup/atomic-replace path, and verify the resolved CLI version plus patched behavior.
After source patches, verify bundled markers in `~/.bun/install/global/node_modules/@oh-my-pi/pi-coding-agent/dist/cli.js` when visual behavior matters.

- On each OMP/Plannotator update, check release notes, docs, and implementation for native equivalents to every relevant local monkey-patch. Migrate only with evidence of behavioral equivalence; remove obsolete patches, routes, and markers and update checks. Keep protective patches when equivalence is unclear, and report replacements, remaining patches with reasons, and any patches with no native equivalent.
- Plannotator 0.29.8 OMP `session_branch` compatibility: upstream still registers only `session_switch` for OMP in both Inbox and planning-phase handlers, so `patchPlannotatorInboxBranch` refreshes Inbox claim/wake and `patchPlannotatorPhaseBranch` resynchronizes planning state. On each extension update, inspect pristine upstream handlers for equivalent branch handling; once verified, remove the corresponding local patches, routes, imports and tests rather than carrying duplicates. Verify delivery to the forked session and ordinary switch/resume behavior before removal; the local patch has not been verified with a live Inbox reply after fork.

## Code Conventions & Common Patterns

- Keep patches small and anchor-based. Prefer adding alternatives to `replaceAny(...)` over loosening validation.
- Patch helpers should fail loudly on upstream drift; do not silently skip unknown source shapes.
- Preserve older replacement alternatives when adapting to new OMP versions.
- Use TypeScript ESM style for commands/extensions: `export default function (...)` returning commands or registering hooks.
- Keep command output bounded. Example: `agent/commands/backpass/index.ts` trims output to `MAX_OUTPUT` before returning it to the model.
- Prefer pure helpers for testable logic. Example: `agent/extensions/r.ts` exports `transformTmuxName(...)`, tested by `tests/r.test.ts`.
- Event extensions should be cheap and non-blocking; fire-and-forget external status updates should catch errors, e.g. `pi.exec(...).catch(() => {})`.
- User-facing shell snippets should be Fish-compatible.
- For new image-processing code, prefer Bun 1.4+ `Bun.Image` / `Bun.file(path).image()` before adding `sharp`.
- Avoid speculative abstractions. This repo favors direct, boring patch modules and explicit command wrappers.

## Important Files

- `AGENTS.md` — this repository guide.
- `agent/config.yml` — primary OMP runtime behavior: quiet startup, theme, STT, status line, model/provider order, UI defaults.
- `agent/models.yml` — OmniRoute/Zen model provider definitions and model aliases.
- `agent/settings.json` — OMP plugin package list and npm command.
- `agent/mcp.json` — MCP server configuration.
- `agent/keybindings.yml` — keybindings such as `ctrl+k` compact and `shift+enter`/`ctrl+j` newline.
- `agent/themes/starship-nord.json` — intentional Starship-like visual design.
- `agent/commands/backpass/index.ts` — Backpass slash command wrapper.
- `agent/extensions/r.ts` and `tests/r.test.ts` — rename helper and its minimal test.
- `apply-omp-monkey-patches.mjs` — main OMP patch orchestrator and runtime-state link setup.
- `patches/routes.mjs` — maps patch functions to installed OMP, TUI, AI, and plugin file targets.
- `patches/status-line.mjs` — Starship-like status-line path/git/model/session segment patches.
- `patches/installed-ai-plannotator.mjs` and `patches/plannotator.mjs` — Plannotator/runtime compatibility patches.
- `patches/plannotator-inbox-sidebar-restart.mjs` — hides the Inbox sidebar's restart row; `build-plannotator-setup-goal.mjs` pins the pristine `Sidebar.tsx` hash and applies it on every build.
- `apply-backpass-omp-patches.mjs` — installed Backpass compatibility patcher.

## Runtime/Tooling Preferences

- Interactive shell: Fish. Write manual commands in Fish syntax.
- OMP installed package root: `~/.bun/install/global/node_modules/@oh-my-pi/pi-coding-agent`.
- OMP bundled CLI: `~/.bun/install/global/node_modules/@oh-my-pi/pi-coding-agent/dist/cli.js`; source patches must be followed by bundle rebuild via the patch script.
- Backpass installed package root is discovered from `command -v backpass`; common path is `~/.volta/tools/image/packages/backpass/lib/node_modules/backpass`.
- `acpx` custom-agent prompt syntax for OMP is subcommand-based:

```fish
acpx --agent "omp acp" prompt -s <session> --file <prompt-file>
```

- Live plugin install is separate from `agent/npm`: `~/.omp/plugins`. Updating `agent/npm` alone does not update the OMP-loaded plugin.
- OMP runtime state must live outside git. The patch script redirects sessions/blobs/databases to `~/.local/share/omp` and terminal sessions to `~/.local/state/omp`.
- Web search provider convention: start with `provider: "parallel"`; if it fails, retry `serper`, then `tavily`, then `exa`.

### OmniRoute Luna fast/priority (verified 2026-10-27)

- `modelRoles.<role>` selects the model and thinking level; `:max` is reasoning effort, not a service tier.
- Our local `patchModelControlsLunaPriority` in `patches/installed-ai-plannotator.mjs` forces `priority` for `omniroute/cx/gpt-6-luna`, even with `tier.openai: none`. The installed `session/model-controls.ts` implements this in `#serviceTierFor`.
- This override is model-specific, not role-specific: `smol` on Luna `:max` already requests priority, as do other roles using the same Luna model.
- Our patched `serviceTierFamily` in installed `pi-ai/src/types.ts` classifies only `cx/gpt-6-luna` as OpenAI-family for the `omniroute` provider. OmniRoute `cx/gpt-6.1-terra` and `cx/gpt-6.1-sol` return no family, so `tier.openai` and the Luna override do not enable priority for them.
- Do not claim that enabling Luna fast also enables it for Terra/default or Sol/slow. Recheck these local patches after upstream changes; this behavior is not a general OMP guarantee.
- Verified at the installed-source level. Whether OmniRoute and its upstream actually honor priority was not independently verified.

## Testing & QA

Use the smallest command that covers the change.

- Patch-script syntax:

```fish
node --check apply-omp-monkey-patches.mjs
node --check apply-backpass-omp-patches.mjs
```

- Reapply all OMP patches and rebuild bundle:

```fish
node apply-omp-monkey-patches.mjs
```

- OMP prompt smoke:

```fish
fish -lc 'timeout 45s omp --no-session -p "Ответь одним словом: ok"'
```

Expected output includes `ok`.

- Interactive visual verification is required for UI/status-line/editor changes. Capture a PTY startup and check for:
  - `Welcome from Oh My Pi`
  - basename path such as `omp`, not `/Users/tim/dev/dotfiles/omp`
  - Starship-like `on  ... via ...` with `context_pct` after the model segment
  - prompt gutter ` `
  - project aliases `urban-prime-mono` → `upm` and `qutebrowser` → `qt`
  - narrow SSH-like PTY (40–80 columns): known context occupancy remains visible as a percentage even when lower-priority segments must yield; test with a session containing actual usage, not only an empty startup

After every OMP update or status-line patch, run `node --test patches/status-band.test.mjs`, reapply patches twice to check idempotency, and verify the wide and narrow PTY output above. An empty session can have unknown occupancy and is not evidence that percentage rendering works.

- Backpass compatibility smoke:

```fish
node apply-backpass-omp-patches.mjs
backpass analyze --max-transcripts 1 --jobs 1
```

Expected result: `0 failed`. Older failed transcript rows in `backpass status` are retried by the next analyze run.

- Extension unit test example:

```fish
bun test tests/r.test.ts
```

- Before committing, inspect only intended paths:

```fish
git -C /Users/tim/dev/dotfiles status --short -- omp
git -C /Users/tim/dev/dotfiles diff --stat -- omp
```

Do not include unrelated parent-repo changes such as other dotfile areas unless the user explicitly asks.

## Cleanup

Delete what you no longer need instead of leaving it around: `/tmp` build copies and extraction trees, downloaded tarballs, superseded candidate binaries, and one-off verification directories. `bun pm cache rm` is safe — the next install re-downloads.

Keep the Plannotator rollback contract: `~/.cache/plannotator-source` holds the current and previous pinned versions, and `~/.local/bin/plannotator.before-setup-goal-*` keeps the two newest rollback binaries.
