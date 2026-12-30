import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstalledAiPlannotatorPatches } from "./installed-ai-plannotator.mjs";

const patches = createInstalledAiPlannotatorPatches({
  replaceOnce() {},
  replaceAny() {},
  insertAfter() {},
  insertBefore() {},
});

test("use native OpenAI schema normalization and keep completion sanitizer wiring", () => {
  assert.equal("patchPiAiSchemaNormalize" in patches, false);
  assert.equal(typeof patches.patchPiAiOpenAICompletions, "function");
});

function openaiCompletionsSource({
  withGoogleImport,
  withGoogleUse,
  sanitized,
}) {
  const members = [
    "adaptSchemaForStrict",
    "findStrictToolSchemaViolation",
    "flattenExclusiveRequiredRootUnion",
    "NO_STRICT",
    ...(withGoogleImport ? ["normalizeSchemaForGoogle"] : []),
    "normalizeSchemaForMoonshot",
    "sanitizeSchemaForGrammar",
    "toolWireSchema",
  ];
  return `import {\n${members.map((name) => `\t${name},\n`).join("")}} from "../utils/schema";

function applyToolSchemaFlavor(parameters) {
${withGoogleUse ? "\tconst normalized = normalizeSchemaForGoogle(parameters);\n" : ""}\treturn parameters;
}

function convertTools(tool, strict) {
\t\tconst baseParameters = ${sanitized ? "sanitizeSchemaForOpenAIResponses(toolWireSchema(tool))" : "toolWireSchema(tool)"};
\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);
\t\treturn adapted;
}

function finish(output) {
\t\t\tif (output.stopReason === "stop" && output.content.some(b => b.type === "toolCall")) {
\t\t\t\toutput.stopReason = "toolUse";
\t\t\t}
}`;
}

test("19.3 openai-completions keeps normalizeSchemaForGoogle and heals dropped imports", () => {
  const fresh = openaiCompletionsSource({
    withGoogleImport: true,
    withGoogleUse: true,
    sanitized: false,
  });
  const once = applied.patchPiAiOpenAICompletions(fresh);
  assert.match(once, /\n\tnormalizeSchemaForGoogle,\n/);
  assert.match(
    once,
    /\n\tsanitizeSchemaForGrammar,\n\tsanitizeSchemaForOpenAIResponses,\n\ttoolWireSchema,\n/,
  );
  assert.match(
    once,
    /sanitizeSchemaForOpenAIResponses\(toolWireSchema\(tool\)\)/,
  );
  assert.equal(applied.patchPiAiOpenAICompletions(once), once);

  // Earlier runs of this patch dropped the upstream import while its callers stayed.
  const previousPatchOutput = openaiCompletionsSource({
    withGoogleImport: false,
    withGoogleUse: true,
    sanitized: true,
  });
  const healed = applied.patchPiAiOpenAICompletions(previousPatchOutput);
  assert.match(healed, /\n\tnormalizeSchemaForGoogle,\n/);
  assert.equal(applied.patchPiAiOpenAICompletions(healed), healed);

  // Sources that never call normalizeSchemaForGoogle do not gain the import.
  const older = openaiCompletionsSource({
    withGoogleImport: false,
    withGoogleUse: false,
    sanitized: true,
  });
  const olderOnce = applied.patchPiAiOpenAICompletions(older);
  assert.match(olderOnce, /\n\tsanitizeSchemaForOpenAIResponses,\n/);
  assert.doesNotMatch(olderOnce, /normalizeSchemaForGoogle/);
});

function replaceOnce(content, oldText, newText, label) {
  if (content.includes(newText))
    return { content, changed: false, already: true };
  const count = content.split(oldText).length - 1;
  if (count !== 1)
    throw new Error(`${label}: expected one anchor, found ${count}`);
  return {
    content: content.replace(oldText, () => newText),
    changed: true,
    already: false,
  };
}

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText))
    return { content, changed: false, already: true };
  for (const oldText of alternatives) {
    if (content.split(oldText).length - 1 === 1)
      return replaceOnce(content, oldText, newText, label);
  }
  throw new Error(`${label}: no alternative matched`);
}

const applied = createInstalledAiPlannotatorPatches({
  replaceOnce,
  replaceAny,
  insertAfter() {},
  insertBefore() {},
});

test("19.3 turn recovery keeps its RetriesExhausted branch when provider finish errors retry", () => {
  const source = `\t\tif (this.#hasReplayUnsafeOutput(message) && !replaySafeUnexecutedTools) return false;
\t\tif (AIError.is(id, AIError.Flag.AccountPolicy) || this.isClassifierRefusal(message)) return true;
\t\t// Admitted only so the retry handler can walk the fallback chain; it treats the
\t\t// flag as this model's spent budget and never replays the same model.
\t\tif (AIError.is(id, AIError.Flag.RetriesExhausted)) return true;
\t\treturn AIError.retriable(id);`;
  const once = applied.patchTurnRecovery(source);
  assert.match(once, /providerFinishErrorReplaySafe/);
  assert.match(once, /AIError\.Flag\.RetriesExhausted/);
  assert.equal(applied.patchTurnRecovery(once), once);
});

test("19.3 pi-ai service tiers keep the devin lane and add the OmniRoute Luna family", () => {
  const source = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
\tif (model.api === "devin-agent") return model.priorityLane ? "devin" : undefined;
\tconst provider = model.provider;
\tif (provider === "openrouter") {`;
  const once = applied.patchPiAiTypes(source);
  assert.match(once, /devin-agent/);
  assert.match(
    once,
    /\tif \(model\.provider === "omniroute"\) return model\.id === "cx\/gpt-6-luna" \? "openai" : undefined;/,
  );
  assert.equal(applied.patchPiAiTypes(once), once);
});

test("19.8.11 service tier keeps Fireworks Nexus and always gives OmniRoute Luna priority", () => {
  const source = `export function serviceTierForModel(
\tsettings: Settings,
\tmodel: Model,
\ttiers: ServiceTierByFamily,
): ServiceTier | undefined {
\tif (model.provider === "fireworks" || model.provider === "fireworks-nexus") {
\t\treturn cfgProvidersFireworksTier.get(settings) === "priority" &&
\t\t\t!isFireworksFastModelId(model.id) &&
\t\t\tshouldSendServiceTier("priority", model)
\t\t\t? "priority"
\t\t\t: undefined;
\t}
\treturn resolveModelServiceTier(tiers, model);
}`;
  const once = applied.patchModelControlsLunaPriority(source);
  assert.match(
    once,
    /\tif \(model\.provider === "omniroute" && model\.id === "cx\/gpt-6-luna"\) return "priority";\n\tif \(model\.provider === "fireworks" \|\| model\.provider === "fireworks-nexus"\)/,
  );
  assert.equal(applied.patchModelControlsLunaPriority(once), once);
});

test("19.8.12 serviceTierFamily preserves devin detection and only gives OmniRoute Luna an OpenAI family", () => {
  const source = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
\tif (model.api === "devin-agent") {
\t\treturn model.priorityLane !== undefined || model.serviceTiers?.includes("priority") === true
\t\t\t? "devin"
\t\t\t: undefined;
\t}
\tconst provider = model.provider;
\tif (provider === "openrouter") {`;
  const once = applied.patchPiAiTypes(source);
  assert.match(once, /model\.api === "devin-agent"/);
  assert.match(
    once,
    /\tif \(model\.provider === "omniroute"\) return model\.id === "cx\/gpt-6-luna" \? "openai" : undefined;\n\tconst provider = model\.provider;/,
  );
  assert.equal(applied.patchPiAiTypes(once), once);
});

test("19.9.0 serviceTierFamily keeps the identity-aware openrouter/stencil lanes", () => {
  const source = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
\tif (model.api === "devin-agent") {
\t\treturn model.priorityLane !== undefined || model.serviceTiers?.includes("priority") === true
\t\t\t? "devin"
\t\t\t: undefined;
\t}
\tconst provider = model.provider;
\tif (provider === "openrouter" || provider === "stencil") {`;
  const once = applied.patchPiAiTypes(source);
  assert.match(once, /model\.api === "devin-agent"/);
  assert.match(
    once,
    /\tif \(model\.provider === "omniroute"\) return model\.id === "cx\/gpt-6-luna" \? "openai" : undefined;\n\tconst provider = model\.provider;\n\tif \(provider === "openrouter" \|\| provider === "stencil"\) \{/,
  );
  assert.equal(applied.patchPiAiTypes(once), once);
});
