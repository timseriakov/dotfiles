export function createInstalledAiPlannotatorPatches(ctx) {
  const { replaceOnce, replaceAny, insertAfter, insertBefore } = ctx;

  // Add our helpers to the upstream ../utils/schema import without dropping
  // anything already there, so newer upstream names (e.g.
  // normalizeSchemaForGoogle) and already patched sources both stay valid.
  function ensureSchemaImports(content, names) {
    const match = content.match(
      /import \{\n((?:\t(?:type )?[A-Za-z_$][\w$]*,\n)+)\} from "\.\.\/utils\/schema";/,
    );
    if (!match)
      throw new Error(
        "pi-ai openai-completions: ../utils/schema import block not found",
      );
    const nameOf = (line) =>
      line
        .trim()
        .replace(/,$/, "")
        .replace(/^type /, "");
    const lines = match[1].split("\n").filter(Boolean);
    const present = new Set(lines.map(nameOf));
    const missing = names.filter((name) => !present.has(name));
    if (missing.length === 0) return content;
    for (const name of missing) {
      const at = lines.findIndex((line) => nameOf(line) > name);
      lines.splice(at === -1 ? lines.length : at, 0, `\t${name},`);
    }
    return content.replace(
      match[0],
      `import {\n${lines.join("\n")}\n} from "../utils/schema";`,
    );
  }

  function patchPiAiOpenAICompletions(content) {
    // normalizeSchemaForGoogle is upstream 19.3 wiring; restore it when an
    // earlier run of this patch dropped it from an already patched source.
    let out = ensureSchemaImports(content, [
      "sanitizeSchemaForOpenAIResponses",
      ...(content.includes("normalizeSchemaForGoogle(")
        ? ["normalizeSchemaForGoogle"]
        : []),
    ]);
    if (
      out.includes('const typesRoot = compat.toolSchemaFlavor === "typed-root"')
    ) {
      out = replaceAny(
        out,
        [
          `\t\tconst baseParameters = rejectRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(toolWireSchema(tool))\n\t\t\t: toolWireSchema(tool);`,
          `\t\tconst baseParameters = rejectRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(sanitizeSchemaForOpenAIResponses(toolWireSchema(tool)))\n\t\t\t: sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));`,
        ],
        `\t\tconst baseParameters = rejectRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(sanitizeSchemaForOpenAIResponses(toolWireSchema(tool)))\n\t\t\t: sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));`,
        "pi-ai openai-completions global schema sanitizer",
      ).content;
    } else if (
      out.includes(
        "const rejectRootObjectUnion = compat.rejectRootObjectUnion;",
      )
    ) {
      out = replaceAny(
        out,
        [
          `\t\tconst baseParameters = rejectRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(toolWireSchema(tool))\n\t\t\t: toolWireSchema(tool);\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
          `\t\tconst baseParameters = rejectRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(sanitizeSchemaForOpenAIResponses(toolWireSchema(tool)))\n\t\t\t: sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
        ],
        `\t\tconst baseParameters = rejectRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(sanitizeSchemaForOpenAIResponses(toolWireSchema(tool)))\n\t\t\t: sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
        "pi-ai openai-completions global schema sanitizer",
      ).content;
    } else if (
      out.includes(
        'const rejectXaiRootObjectUnion = provider === "xai" || provider === "xai-oauth";',
      )
    ) {
      out = replaceAny(
        out,
        [
          `\t\tconst baseParameters = rejectXaiRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(toolWireSchema(tool))\n\t\t\t: toolWireSchema(tool);\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
          `\t\tconst baseParameters = rejectXaiRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(sanitizeSchemaForOpenAIResponses(toolWireSchema(tool)))\n\t\t\t: sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
        ],
        `\t\tconst baseParameters = rejectXaiRootObjectUnion\n\t\t\t? flattenExclusiveRequiredRootUnion(sanitizeSchemaForOpenAIResponses(toolWireSchema(tool)))\n\t\t\t: sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
        "pi-ai openai-completions global schema sanitizer",
      ).content;
    } else {
      out = replaceAny(
        out,
        [
          `\t\tconst baseParameters = toolWireSchema(tool);\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
          `\t\tconst baseParameters = sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
        ],
        `\t\tconst baseParameters = sanitizeSchemaForOpenAIResponses(toolWireSchema(tool));\n\t\tconst adapted = adaptSchemaForStrict(baseParameters, strict);`,
        "pi-ai openai-completions workspace schema sanitizer",
      ).content;
    }

    out = replaceAny(
      out,
      [
        `\t\t\tif (output.stopReason === "error" && output.errorMessage === "Provider returned error finish_reason" && hasVisibleAssistantContent(output)) {
\t\t\t\toutput.stopReason = "stop";
\t\t\t\toutput.errorMessage = undefined;
\t\t\t}

\t\t\tif (output.stopReason === "stop" && output.content.some(b => b.type === "toolCall")) {
\t\t\t\toutput.stopReason = "toolUse";
\t\t\t}`,
        `\t\t\tif (output.stopReason === "stop" && output.content.some(b => b.type === "toolCall")) {
\t\t\t\toutput.stopReason = "toolUse";
\t\t\t}`,
      ],
      `			// Bare provider finish_reason:error is retried by TurnRecovery, even after partial text.
			if (output.stopReason === "stop" && output.content.some(b => b.type === "toolCall")) {
				output.stopReason = "toolUse";
			}`,
      "pi-ai openai-completions retry finish_reason errors after partial text",
    ).content;
    return out;
  }

  function patchTurnRecovery(content) {
    const retryClass1930 = `\t\tif (this.#hasReplayUnsafeOutput(message) && !replaySafeUnexecutedTools) return false;
\t\tif (AIError.is(id, AIError.Flag.AccountPolicy) || this.isClassifierRefusal(message)) return true;
\t\t// Admitted only so the retry handler can walk the fallback chain; it treats the
\t\t// flag as this model's spent budget and never replays the same model.
\t\tif (AIError.is(id, AIError.Flag.RetriesExhausted)) return true;
\t\treturn AIError.retriable(id);`;
    const retryClass1930Patched = `\t\tconst providerFinishErrorReplaySafe =
\t\t\tAIError.is(id, AIError.Flag.ProviderFinishError) &&
\t\t\t!message.content.some(
\t\t\t\tblock => block.type === "toolCall" || block.type === "image" || block.type === "anthropicServerTool",
\t\t\t);
\t\tif (this.#hasReplayUnsafeOutput(message) && !replaySafeUnexecutedTools && !providerFinishErrorReplaySafe) return false;
\t\tif (providerFinishErrorReplaySafe) return true;
\t\tif (AIError.is(id, AIError.Flag.AccountPolicy) || this.isClassifierRefusal(message)) return true;
\t\t// Admitted only so the retry handler can walk the fallback chain; it treats the
\t\t// flag as this model's spent budget and never replays the same model.
\t\tif (AIError.is(id, AIError.Flag.RetriesExhausted)) return true;
\t\treturn AIError.retriable(id);`;
    if (content.includes(retryClass1930Patched)) return content;
    if (content.includes(retryClass1930)) {
      return replaceAny(
        content,
        [retryClass1930],
        retryClass1930Patched,
        "turn-recovery retries provider finish_reason after partial text",
      ).content;
    }
    return replaceAny(
      content,
      [
        `\t\tif (this.#hasReplayUnsafeOutput(message) && !replaySafeUnexecutedTools) return false;
\t\tif (AIError.is(id, AIError.Flag.AccountPolicy) || this.isClassifierRefusal(message)) return true;
\t\treturn AIError.retriable(id);`,
        `\t\tconst providerFinishErrorReplaySafe =
\t\t\tAIError.is(id, AIError.Flag.ProviderFinishError) &&
\t\t\t!message.content.some(
\t\t\t\tblock => block.type === "toolCall" || block.type === "image" || block.type === "anthropicServerTool",
\t\t\t);
\t\tif (this.#hasReplayUnsafeOutput(message) && !replaySafeUnexecutedTools && !providerFinishErrorReplaySafe) return false;
\t\tif (providerFinishErrorReplaySafe) return true;
\t\tif (AIError.is(id, AIError.Flag.AccountPolicy) || this.isClassifierRefusal(message)) return true;
\t\treturn AIError.retriable(id);`,
      ],
      `\t\tconst providerFinishErrorReplaySafe =
\t\t\tAIError.is(id, AIError.Flag.ProviderFinishError) &&
\t\t\t!message.content.some(
\t\t\t\tblock => block.type === "toolCall" || block.type === "image" || block.type === "anthropicServerTool",
\t\t\t);
\t\tif (this.#hasReplayUnsafeOutput(message) && !replaySafeUnexecutedTools && !providerFinishErrorReplaySafe) return false;
\t\tif (providerFinishErrorReplaySafe) return true;
\t\tif (AIError.is(id, AIError.Flag.AccountPolicy) || this.isClassifierRefusal(message)) return true;
\t\treturn AIError.retriable(id);`,
      "turn-recovery retries provider finish_reason after partial text",
    ).content;
  }

  function patchPiAiTypes(content) {
    // 19.8.12 expanded the devin-agent lane and switched on model identity.
    const current19812 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.api === "devin-agent") {
		return model.priorityLane !== undefined || model.serviceTiers?.includes("priority") === true
			? "devin"
			: undefined;
	}
	const provider = model.provider;
	if (provider === "openrouter") {`;
    const patched19812 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.api === "devin-agent") {
		return model.priorityLane !== undefined || model.serviceTiers?.includes("priority") === true
			? "devin"
			: undefined;
	}
	if (model.provider === "omniroute") return model.id === "cx/gpt-6-luna" ? "openai" : undefined;
	const provider = model.provider;
	if (provider === "openrouter") {`;
    // 19.9.0 reads model identity for the openrouter/stencil lanes.
    const current1990 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.api === "devin-agent") {
		return model.priorityLane !== undefined || model.serviceTiers?.includes("priority") === true
			? "devin"
			: undefined;
	}
	const provider = model.provider;
	if (provider === "openrouter" || provider === "stencil") {`;
    const patched1990 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.api === "devin-agent") {
		return model.priorityLane !== undefined || model.serviceTiers?.includes("priority") === true
			? "devin"
			: undefined;
	}
	if (model.provider === "omniroute") return model.id === "cx/gpt-6-luna" ? "openai" : undefined;
	const provider = model.provider;
	if (provider === "openrouter" || provider === "stencil") {`;
    // 19.3.0 added an early devin-agent lane before the provider switch.
    const current1930 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.api === "devin-agent") return model.priorityLane ? "devin" : undefined;
	const provider = model.provider;
	if (provider === "openrouter") {`;
    const patched1930 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.api === "devin-agent") return model.priorityLane ? "devin" : undefined;
	if (model.provider === "omniroute") return model.id === "cx/gpt-6-luna" ? "openai" : undefined;
	const provider = model.provider;
	if (provider === "openrouter") {`;
    const current = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	const provider = model.provider;
	if (provider === "openrouter") {`;
    const previousLunaOnly = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.provider === "omniroute" && model.id === "cx/gpt-5.6-luna") return "openai";
	const provider = model.provider;
	if (provider === "openrouter") {`;
    const previousPatched = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
\tif (model.provider === "omniroute") return model.id === "cx/gpt-5.6-luna" ? "openai" : undefined;
\tconst provider = model.provider;
\tif (provider === "openrouter") {`;
    const previousPatchedV6 = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
\tif (model.provider === "omniroute") return model.id === "cx/gpt-6-luna" ? "openai" : undefined;
\tconst provider = model.provider;
\tif (provider === "openrouter") {`;
    const patched = `export function serviceTierFamily(model: ServiceTierModel): ServiceTierFamily | undefined {
	if (model.provider === "omniroute") return model.id === "cx/gpt-6-luna" ? "openai" : undefined;
	const provider = model.provider;
	if (provider === "openrouter") {`;
    if (content.includes(patched1990)) return content;
    if (content.includes(current1990)) {
      return replaceAny(
        content,
        [current1990],
        patched1990,
        "pi-ai Luna-only service tier family",
      ).content;
    }
    if (content.includes(patched19812)) return content;
    if (content.includes(current19812)) {
      return replaceAny(
        content,
        [current19812],
        patched19812,
        "pi-ai Luna-only service tier family",
      ).content;
    }
    if (content.includes(patched1930)) return content;
    if (content.includes(current1930)) {
      return replaceAny(
        content,
        [current1930],
        patched1930,
        "pi-ai Luna-only service tier family",
      ).content;
    }
    return replaceAny(
      content,
      [current, previousLunaOnly, previousPatched, previousPatchedV6, patched],
      patched,
      "pi-ai Luna-only service tier family",
    ).content;
  }

  function patchModelControlsLunaPriority(content) {
    const lunaLine =
      '\tif (model.provider === "omniroute" && model.id === "cx/gpt-6-luna") return "priority";\n';
    const currentV19_8_11 = `export function serviceTierForModel(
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
    const currentV18_17_0 = `export function serviceTierForModel(
\tsettings: Settings,
\tmodel: Model,
\ttiers: ServiceTierByFamily,
): ServiceTier | undefined {
\tif (model.provider === "fireworks") {
\t\treturn cfgProvidersFireworksTier.get(settings) === "priority" && !isFireworksFastModelId(model.id)
\t\t\t? "priority"
\t\t\t: undefined;
\t}
\treturn resolveModelServiceTier(tiers, model);
}`;
    for (const current of [currentV19_8_11, currentV18_17_0]) {
      const patched = current.replace(
        "\tif (model.provider",
        `${lunaLine}\tif (model.provider`,
      );
      if (content.includes(patched)) return content;
      if (content.includes(current)) return content.replace(current, patched);
    }
    throw new Error(
      "Luna always uses priority service tier: unknown upstream shape",
    );
  }

  return {
    patchPiAiOpenAICompletions,
    patchTurnRecovery,
    patchPiAiTypes,
    patchModelControlsLunaPriority,
  };
}
