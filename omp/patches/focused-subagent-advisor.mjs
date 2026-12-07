export function createFocusedSubagentAdvisorPatch({
  insertAfter,
  replaceOnce,
}) {
  function patchAdvisorCommand(content) {
    let out = replaceOnce(
      content,
      "const stats = runtime.ctx.session.getAdvisorStats();",
      "const stats = runtime.ctx.viewSession.getAdvisorStats();",
      "show focused session Advisor status in autocomplete",
    ).content;
    // 19.4.0 folds the toggles into toggleAdvisor(verb, session, warn) and runs
    // the TUI handler through thenClear(async (ctx, command) => …).
    const toggle194 = `\t\t\t\tctx.showStatus(await toggleAdvisor(verb, ctx.session, text => ctx.showWarning(text)));\n`;
    const toggle194Focused = `\t\t\t\tctx.showStatus(await toggleAdvisor(verb, ctx.viewSession, text => ctx.showWarning(text)));\n`;
    if (out.includes(toggle194Focused)) return out;
    if (out.includes(toggle194)) {
      return replaceOnce(
        out,
        toggle194,
        toggle194Focused,
        "target focused session for /advisor toggles",
      ).content;
    }
    const handlerAnchor = `\t\thandleTui: async (command, runtime) => {\n\t\t\tconst { verb, rest } = parseSubcommand(command.args);\n`;
    out = insertAfter(
      out,
      handlerAnchor,
      "\t\t\tconst target = runtime.ctx.viewSession;\n",
      "target focused session for /advisor toggles",
    ).content;
    // 19.3.0 routes every TUI toggle through enableAdvisor() and repeats the
    // set call for on/off; rewrite the three TUI blocks as a unit.
    const tuiToggle = `\t\t\tif (!verb || verb === "toggle") {\n\t\t\t\tconst configured = !runtime.ctx.session.isAdvisorEnabled();\n\t\t\t\tconst active = configured\n\t\t\t\t\t? await enableAdvisor(runtime.ctx.session, text => runtime.ctx.showWarning(text))\n\t\t\t\t\t: runtime.ctx.session.setAdvisorEnabled(false);`;
    const tuiToggleFocused = `\t\t\tif (!verb || verb === "toggle") {\n\t\t\t\tconst configured = !target.isAdvisorEnabled();\n\t\t\t\tconst active = configured\n\t\t\t\t\t? await enableAdvisor(target, text => runtime.ctx.showWarning(text))\n\t\t\t\t\t: target.setAdvisorEnabled(false);`;
    if (out.includes(tuiToggleFocused)) return out;
    if (out.includes(tuiToggle)) {
      out = replaceOnce(
        out,
        tuiToggle,
        tuiToggleFocused,
        "toggle focused session Advisor",
      ).content;
      out = replaceOnce(
        out,
        "\t\t\t\tconst active = await enableAdvisor(runtime.ctx.session, text => runtime.ctx.showWarning(text));",
        "\t\t\t\tconst active = await enableAdvisor(target, text => runtime.ctx.showWarning(text));",
        "enable focused session Advisor",
      ).content;
      return replaceOnce(
        out,
        "\t\t\t\truntime.ctx.session.setAdvisorEnabled(false);",
        "\t\t\t\ttarget.setAdvisorEnabled(false);",
        "disable focused session Advisor",
      ).content;
    }
    for (const [from, to, label] of [
      [
        "runtime.ctx.session.toggleAdvisorEnabled()",
        "target.toggleAdvisorEnabled()",
        "toggle focused session Advisor",
      ],
      [
        "runtime.ctx.session.isAdvisorEnabled()",
        "target.isAdvisorEnabled()",
        "read focused session Advisor enabled state",
      ],
      [
        "runtime.ctx.session.setAdvisorEnabled(true)",
        "target.setAdvisorEnabled(true)",
        "enable focused session Advisor",
      ],
      [
        "runtime.ctx.session.setAdvisorEnabled(false)",
        "target.setAdvisorEnabled(false)",
        "disable focused session Advisor",
      ],
    ]) {
      out = replaceOnce(out, from, to, label).content;
    }
    return out;
  }

  return { patchFocusedSubagentAdvisorCommand: patchAdvisorCommand };
}
