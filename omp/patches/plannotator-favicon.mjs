export const FAVICON_SOURCE_HASHES = {
  "packages/core/package.json":
    "fed5c399ce1406c577f6b9b6ad1b01d0b479f3af0c18d8ce6ec28867e4bf2da7",
  "packages/core/favicon.ts":
    "e758a4487e375b10311d372a8df9d433e26ed6138bf5186d7e2129b81909520c",
  "packages/shared/config.ts":
    "92db0ddda49f2d7574333ded89a0a7b728f8214d6bf3bdac0903110cf59f7a76",
  "packages/server/shared-handlers.ts":
    "1082ec24b8aea29ebf4e53d361455c4c77dbf6613ef1d464dd16d59ce0bc31ad",
  "packages/server/index.ts":
    "715744f0a896d3384a7caf90e57eccf3836324010506dc78bdc0346c429bf4e6",
  "packages/server/review.ts":
    "abd4d86a7593a4b6c3c44a3537b6be107553f522bde5c0b4d94f69f7cde212f7",
  "packages/server/annotate.ts":
    "d8a5cb01cb2a5c89c22f41cab70fabdeac11ac27f26240628c91cfceedb93940",
  "packages/server/goal-setup.ts":
    "7f7434518750a7674df49528bb384c930850802212844cda4121ded1a2afe306",
  "packages/server/inbox.ts":
    "123f2afb7b71f9ade2c13a78a7cab46d1c4e60f66dc9605b8cd8979a67e974c5",
  "packages/server/inbox-app-icons.ts":
    "29014894223907d28160356ff5060dc453b7729c86cb22e744ce8ea489d3e920",
  "packages/ui/config/settings.ts":
    "3aff57e8fd644fc9a60a0578ecd272d5f86d1b2d3a1c8d3b456b685e4874104f",
  "packages/ui/components/ThemeProvider.tsx":
    "eb00ac16c117724c0f86fae344fad035eacc21ecd1e98c6e7829e9e39fd07c2a",
  "packages/ui/components/ThemeTab.tsx":
    "2d4695e3cc05a0ae042b7263a147ead98cde3224d501128ca0babfa388fb355f",
  "packages/inbox/api.ts":
    "4fbad5fc09518dcf09920a45cda548624fe8c55cbbf0a4546372b4ad99fb056e",
  "packages/inbox/App.tsx":
    "bb793842e2964fd00509970f95b386d3cd644f7837f186a75bf0e16fa1c68432",
  "packages/inbox/tabCount.ts":
    "7ca3f594871cb662b6836bdcaf77bd6d8edfdf3a7dc13cc1239cab13cfb0e45c",
  "packages/inbox/components/AppearanceSettings.tsx":
    "df2cb307b37494e8b4c3943365d12f38d74d056fa34c6d61f89985363708d603",
};

export const FAVICON_RESTORED_FILES = {
  "packages/core/favicon.ts": "core-favicon.ts",
  "packages/ui/components/ThemeProvider.tsx": "ui-ThemeProvider.tsx",
  "packages/ui/components/ThemeTab.tsx": "ui-ThemeTab.tsx",
  "packages/inbox/tabCount.ts": "inbox-tabCount.ts",
  "packages/server/inbox-app-icons.ts": "server-inbox-app-icons.ts",
};

export const FAVICON_NEW_FILES = {
  "packages/core/favicon-style.ts": "core-favicon-style.ts",
  "packages/inbox/faviconChoice.ts": "inbox-faviconChoice.ts",
};

function insertAfter(content, anchor, insertion, label) {
  if (content.includes(insertion)) return content;
  const count = content.split(anchor).length - 1;
  if (count !== 1)
    throw new Error(
      `Favicon patch '${label}' expected one anchor, found ${count}`,
    );
  return content.replace(anchor, () => anchor + insertion);
}

function insertBefore(content, anchor, insertion, label) {
  if (content.includes(insertion)) return content;
  const count = content.split(anchor).length - 1;
  if (count !== 1)
    throw new Error(
      `Favicon patch '${label}' expected one anchor, found ${count}`,
    );
  return content.replace(anchor, () => insertion + anchor);
}

function replaceExact(content, before, after, label) {
  if (content.includes(after)) return content;
  const count = content.split(before).length - 1;
  if (count !== 1)
    throw new Error(
      `Favicon patch '${label}' expected one match, found ${count}`,
    );
  return content.replace(before, () => after);
}

function replaceAll(content, before, after, label) {
  const count = content.split(before).length - 1;
  if (count !== 1)
    throw new Error(
      `Favicon patch '${label}' expected one match, found ${count}`,
    );
  return content.replace(before, () => after);
}

export function patchPlannotatorFavicon(sources) {
  const out = { ...sources };

  out["packages/core/package.json"] = insertAfter(
    out["packages/core/package.json"],
    '    "./favicon": "./favicon.ts",\n',
    '    "./favicon-style": "./favicon-style.ts",\n',
    "core package favicon-style export",
  );

  out["packages/shared/config.ts"] = insertAfter(
    out["packages/shared/config.ts"],
    "import type { DefaultDiffType, DiffLineBgIntensity, DiffOptions, DisplayOptions, JjDefaultDiffType, ReviewDefaults, ThemeConfig } from '@plannotator/core/config-types';\n",
    "import { isFaviconStyle, type FaviconStyle } from './favicon';\n",
    "shared config favicon import",
  );
  out["packages/shared/config.ts"] = replaceExact(
    out["packages/shared/config.ts"],
    "export type { DefaultDiffType, DiffLineBgIntensity, DiffOptions, DisplayOptions, JjDefaultDiffType, ReviewDefaults, ThemeConfig };\n",
    "export type { DefaultDiffType, DiffLineBgIntensity, DiffOptions, DisplayOptions, JjDefaultDiffType, ReviewDefaults, ThemeConfig, FaviconStyle };\n",
    "shared config favicon type export",
  );
  out["packages/shared/config.ts"] = replaceExact(
    out["packages/shared/config.ts"],
    "  /**\n   * The favicon style older releases let people pick ('glass', 'yellow', 'totman'). No longer read or written: there\n   * is one favicon for everybody (core/favicon.ts). A value already in config.json stays there, untouched.\n   */\n  favicon?: unknown;\n",
    "  /**\n   * Selected favicon style for Plannotator application surfaces: glass, yellow or totman (Face).\n   */\n  favicon?: FaviconStyle;\n",
    "shared config favicon field",
  );
  out["packages/shared/config.ts"] = insertAfter(
    out["packages/shared/config.ts"],
    "  reviewDefaults?: ReviewDefaults;\n  theme?: ThemeConfig;\n",
    "  favicon?: FaviconStyle;\n",
    "shared config server advert type",
  );
  out["packages/shared/config.ts"] = insertAfter(
    out["packages/shared/config.ts"],
    "    ...(cfg.theme !== undefined && { theme: cfg.theme }),\n",
    "    ...(isFaviconStyle(cfg.favicon) && { favicon: cfg.favicon }),\n",
    "shared config server advert",
  );

  out["packages/ui/config/settings.ts"] = insertAfter(
    out["packages/ui/config/settings.ts"],
    "import { parseFirstRunSeen, parsePermissionMode, type DiffLineBgIntensity, type FirstRunSeen, type PermissionMode, type ReviewDefaults } from '@plannotator/core/config-types';\n",
    "import { DEFAULT_FAVICON_STYLE, isFaviconStyle, type FaviconStyle } from '@plannotator/core/favicon-style';\n",
    "ui settings favicon import",
  );
  out["packages/ui/config/settings.ts"] = insertBefore(
    out["packages/ui/config/settings.ts"],
    "  gridEnabled: {\n",
    "  faviconStyle: {\n    defaultValue: DEFAULT_FAVICON_STYLE as FaviconStyle,\n    fromCookie: () => {\n      const v = storage.getItem('plannotator-favicon');\n      return isFaviconStyle(v) ? v : undefined;\n    },\n    toCookie: (v: FaviconStyle) => storage.setItem('plannotator-favicon', v),\n    serverKey: 'favicon',\n    fromServer: (sc: Record<string, unknown>) => {\n      const v = sc.favicon;\n      return isFaviconStyle(v) ? v : undefined;\n    },\n    toServer: (v: FaviconStyle) => ({ favicon: v }),\n  },\n\n",
    "ui settings faviconStyle",
  );

  out["packages/server/shared-handlers.ts"] = insertAfter(
    out["packages/server/shared-handlers.ts"],
    'import { customThemesAnswer, pageWithCustomThemes } from "@plannotator/shared/theme-files";\n',
    'import { getServerConfig } from "./config";\n',
    "shared handlers config import",
  );
  out["packages/server/shared-handlers.ts"] = replaceExact(
    out["packages/server/shared-handlers.ts"],
    'export function handleFavicon(pathname = "/favicon.png"): Response {\n  const { body, contentType } = pathname === "/favicon.ico" ? faviconIcoBody() : faviconBody();\n',
    'export function handleFavicon(pathname = "/favicon.png"): Response {\n  const style = getServerConfig(null).favicon;\n  const { body, contentType } = pathname === "/favicon.ico" ? faviconIcoBody(style) : faviconBody(style);\n',
    "handleFavicon style",
  );

  const addServerConfigFavicon = (
    path,
    importLine,
    bodyBefore,
    bodyAfter,
    saveAnchor,
    saveInsertion,
  ) => {
    let content = out[path];
    content = insertAfter(
      content,
      importLine,
      'import { isFaviconStyle, type FaviconStyle } from "@plannotator/shared/favicon";\n',
      `${path} favicon import`,
    );
    content = replaceExact(
      content,
      bodyBefore,
      bodyAfter,
      `${path} favicon body`,
    );
    content = insertAfter(
      content,
      saveAnchor,
      saveInsertion,
      `${path} favicon save`,
    );
    out[path] = content;
  };

  addServerConfigFavicon(
    "packages/server/index.ts",
    'import { appendFeedbackRecord, type FeedbackDecision } from "@plannotator/shared/feedback-archive";\n',
    "theme?: Record<string, unknown>; autoUpdate?: unknown;",
    "theme?: Record<string, unknown>; favicon?: FaviconStyle; autoUpdate?: unknown;",
    "              if (body.theme !== undefined) toSave.theme = body.theme;\n",
    "              if (isFaviconStyle(body.favicon)) toSave.favicon = body.favicon;\n",
  );
  addServerConfigFavicon(
    "packages/server/review.ts",
    'import { appendFeedbackRecord, countChangedFiles, deriveFeedbackProject, type FeedbackDecision, type FeedbackReviewTarget } from "@plannotator/shared/feedback-archive";\n',
    "theme?: Record<string, unknown>; autoUpdate?: unknown;",
    "theme?: Record<string, unknown>; favicon?: FaviconStyle; autoUpdate?: unknown;",
    "              if (body.theme !== undefined) toSave.theme = body.theme;\n",
    "              if (isFaviconStyle(body.favicon)) toSave.favicon = body.favicon;\n",
  );
  addServerConfigFavicon(
    "packages/server/annotate.ts",
    'import { appendFeedbackRecord, type FeedbackDecision, type FeedbackSurface } from "@plannotator/shared/feedback-archive";\n',
    "theme?: Record<string, unknown>; autoUpdate?: unknown;",
    "theme?: Record<string, unknown>; favicon?: FaviconStyle; autoUpdate?: unknown;",
    "              if (body.theme !== undefined) toSave.theme = body.theme;\n",
    "              if (isFaviconStyle(body.favicon)) toSave.favicon = body.favicon;\n",
  );

  out["packages/server/goal-setup.ts"] = insertAfter(
    out["packages/server/goal-setup.ts"],
    'import { detectGitUser, getServerConfig, parseDisplayOptionsConfig, saveConfig, saveFirstRunSeen } from "./config";\n',
    'import { isFaviconStyle, type FaviconStyle } from "@plannotator/shared/favicon";\n',
    "goal-setup favicon import",
  );
  out["packages/server/goal-setup.ts"] = insertAfter(
    out["packages/server/goal-setup.ts"],
    "                theme?: Record<string, unknown>;\n",
    "                favicon?: FaviconStyle;\n",
    "goal-setup favicon body",
  );
  out["packages/server/goal-setup.ts"] = insertAfter(
    out["packages/server/goal-setup.ts"],
    "              if (body.theme !== undefined) {\n                toSave.theme = body.theme;\n              }\n",
    "              if (isFaviconStyle(body.favicon)) {\n                toSave.favicon = body.favicon;\n              }\n",
    "goal-setup favicon save",
  );

  out["packages/inbox/api.ts"] = insertAfter(
    out["packages/inbox/api.ts"],
    "import type { InboxSidebarLayout } from '@plannotator/core/inbox-sidebar';\n",
    "import type { FaviconStyle } from '@plannotator/core/favicon';\n",
    "inbox api favicon type import",
  );
  out["packages/inbox/api.ts"] = insertAfter(
    out["packages/inbox/api.ts"],
    "  text_size?: InboxTextSize;\n",
    "  /** The favicon (config.json `favicon`), shared with plan review, code review and annotate: glass unless chosen. */\n  favicon?: FaviconStyle;\n",
    "inbox api settings favicon field",
  );
  out["packages/inbox/api.ts"] = insertAfter(
    out["packages/inbox/api.ts"],
    "  tourFixture: () => get<unknown>(inboxUrl('/tour/fixture.json')),\n",
    "  /** The favicon, written to config.json `favicon` (shared with plan review, code review and annotate). */\n  saveFavicon: (favicon: FaviconStyle) => post<{ favicon: FaviconStyle }>(inboxUrl('/settings'), { favicon }),\n",
    "inbox api saveFavicon",
  );

  out["packages/inbox/App.tsx"] = insertAfter(
    out["packages/inbox/App.tsx"],
    "import { adoptSavedType } from './inboxFont';\n",
    "import { adoptSavedFavicon } from './faviconChoice';\n",
    "inbox app favicon import",
  );
  out["packages/inbox/App.tsx"] = insertAfter(
    out["packages/inbox/App.tsx"],
    "      adoptSavedType(next);\n",
    "      adoptSavedFavicon(next.favicon);\n",
    "inbox app adopt favicon",
  );

  out["packages/inbox/components/AppearanceSettings.tsx"] = insertAfter(
    out["packages/inbox/components/AppearanceSettings.tsx"],
    "import { INBOX_TEXT_SIZES } from '@plannotator/core/inbox-types';\n",
    "import { FAVICON_STYLE_CHOICES, faviconDataUrl } from '@plannotator/core/favicon';\n",
    "appearance favicon import",
  );
  out["packages/inbox/components/AppearanceSettings.tsx"] = insertAfter(
    out["packages/inbox/components/AppearanceSettings.tsx"],
    "import { FontSetting } from './FontSetting';\n",
    "import { chooseFavicon, useInboxFavicon } from '../faviconChoice';\n",
    "appearance favicon choice import",
  );
  out["packages/inbox/components/AppearanceSettings.tsx"] = insertAfter(
    out["packages/inbox/components/AppearanceSettings.tsx"],
    "  const textSize = useInboxTextSize();\n",
    "  const favicon = useInboxFavicon();\n",
    "appearance favicon state",
  );
  out["packages/inbox/components/AppearanceSettings.tsx"] = replaceExact(
    out["packages/inbox/components/AppearanceSettings.tsx"],
    "        <CopyShimmerRow />\n        <PaletteRow />\n      </div>\n",
    '        <CopyShimmerRow />\n        <PaletteRow />\n        {favicon && (\n          <div className="ib-prow" data-settings-favicon={favicon}>\n            <span className="ib-txt">\n              <span className="ib-l" id="ib-favicon-label">\n                Favicon\n              </span>\n              <span className="ib-desc">The icon on this tab and on the installed app. Also plan review, code review and annotate.</span>\n            </span>\n            <span className="ib-ctl">\n              <span className="ib-seg" role="radiogroup" aria-labelledby="ib-favicon-label">\n                {FAVICON_STYLE_CHOICES.map((choice) => (\n                  <label key={choice.id} className="ib-seg-o" data-on={favicon === choice.id ? \'\' : undefined}>\n                    <input type="radio" name="ib-favicon" value={choice.id} checked={favicon === choice.id} onChange={() => void chooseFavicon(choice.id)} />\n                    <img src={faviconDataUrl(choice.id)} alt="" width={16} height={16} className="ib-favicon-o" />\n                    {choice.label}\n                  </label>\n                ))}\n              </span>\n            </span>\n          </div>\n        )}\n      </div>\n',
    "appearance favicon row",
  );

  out["packages/server/inbox.ts"] = insertAfter(
    out["packages/server/inbox.ts"],
    'import { handleCustomThemesScript, handleFavicon } from "./shared-handlers";\n',
    'import { DEFAULT_FAVICON_STYLE, isFaviconStyle, type FaviconStyle } from "@plannotator/shared/favicon";\n',
    "inbox server favicon import",
  );
  out["packages/server/inbox.ts"] = insertAfter(
    out["packages/server/inbox.ts"],
    "    return font;\n  };\n",
    '\n  const faviconState = (): FaviconStyle => {\n    const value = loadConfig().favicon;\n    return isFaviconStyle(value) ? value : DEFAULT_FAVICON_STYLE;\n  };\n\n  const saveFavicon = (input: unknown, validateOnly = false): FaviconStyle => {\n    if (!isFaviconStyle(input)) throw new InboxError("validation_error", "favicon: glass, yellow or totman (Face).", { field: "favicon" });\n    if (validateOnly) return faviconState();\n    saveConfig({ favicon: input });\n    if (loadConfig().favicon !== input) throw new InboxError("config_not_saved", "config.json could not be saved; nothing changed. A config.json that is not valid JSON is never written over: fix or remove it.");\n    return input;\n  };\n',
    "inbox server favicon state",
  );
  out["packages/server/inbox.ts"] = insertAfter(
    out["packages/server/inbox.ts"],
    "    font: fontState(),\n",
    "    favicon: faviconState(),\n",
    "inbox settings favicon response",
  );
  out["packages/server/inbox.ts"] = replaceExact(
    out["packages/server/inbox.ts"],
    "          body.font === undefined &&\n          // `favicon`: what an older window still sends from its old Favicon row. Taken and ignored: there is one favicon.\n          body.favicon === undefined &&\n",
    "          body.font === undefined &&\n          body.favicon === undefined &&\n",
    "inbox settings favicon guard",
  );
  out["packages/server/inbox.ts"] = insertAfter(
    out["packages/server/inbox.ts"],
    "        if (body.font !== undefined) saveFont(body.font, true);\n",
    "        if (body.favicon !== undefined) saveFavicon(body.favicon, true);\n",
    "inbox settings favicon validate",
  );
  out["packages/server/inbox.ts"] = insertAfter(
    out["packages/server/inbox.ts"],
    "        const font = body.font === undefined ? fontState() : saveFont(body.font);\n",
    "        const favicon = body.favicon === undefined ? faviconState() : saveFavicon(body.favicon);\n",
    "inbox settings favicon save",
  );
  out["packages/server/inbox.ts"] = replaceExact(
    out["packages/server/inbox.ts"],
    "tailscale: tailnet, updates: updateState, theme, text_size: textSize, font, ...reactions",
    "tailscale: tailnet, updates: updateState, theme, text_size: textSize, font, favicon, ...reactions",
    "inbox settings favicon response field",
  );
  out["packages/server/inbox.ts"] = replaceExact(
    out["packages/server/inbox.ts"],
    "        const appIcon = inboxAppIconResponse(path);\n",
    "        const appIcon = inboxAppIconResponse(path, faviconState());\n",
    "inbox app icons favicon style",
  );

  return out;
}
