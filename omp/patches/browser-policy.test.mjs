import assert from "node:assert/strict";
import { test } from "node:test";
import { patchBrowserRelayOnly } from "./browser-policy.mjs";

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText))
    return { content, changed: false, already: true };
  for (const oldText of alternatives) {
    if (content.split(oldText).length - 1 === 1) {
      return {
        content: content.replace(oldText, () => newText),
        changed: true,
        already: false,
      };
    }
  }
  throw new Error(`${label} did not match`);
}

const source = `async function invokeBrowser(parameters, session) {\n\tconst parsed = browserSchema(parameters);\n\tif (parsed instanceof type.errors) {\n\t\tthrow new ToolError(\`browser received invalid arguments: \${parsed.summary}\`);\n\t}\n\n\tswitch (parsed.action) {}\n}`;

test("requires an explicit webkit or relay and target before any browser action", () => {
  const patched = patchBrowserRelayOnly(source, { replaceAny });
  assert.match(patched, /const explicitWebKit = parsed\.app === "webkit"/);
  assert.match(
    patched,
    /const explicitRelay = parsed\.app === "relay" && Boolean\(parsed\.target\?\.trim\(\)\)/,
  );
  assert.match(
    patched,
    /explicitWebKit \? browserKind !== "webkit" : browserKind !== "relay"/,
  );
  assert.ok(
    patched.indexOf("const explicitWebKit") <
      patched.indexOf("switch (parsed.action)"),
  );
});

test("replaces the previous relay-only guard without duplicating validation", () => {
  const previousGuard = `\tif (parsed.app !== "relay" || !parsed.target?.trim()) {\n\t\tthrow new ToolError("Use ego-browser for browser automation. OMP relay is an explicit fallback and requires app: \\"relay\\" plus an explicit target.");\n\t}\n\tif ((await resolveBrowserKind(parsed, session)).kind !== "relay") {\n\t\tthrow new ToolError("OMP browser fallback requires the browser relay.");\n\t}\n`;
  const previous = source.replace("\n\tswitch", `${previousGuard}\tswitch`);
  const patched = patchBrowserRelayOnly(previous, { replaceAny });
  assert.equal(patched.match(/parsed instanceof type\.errors/g)?.length, 1);
  assert.doesNotMatch(patched, /OMP relay is an explicit fallback/);
  assert.match(patched, /const explicitWebKit = parsed\.app === "webkit"/);
  assert.equal(patchBrowserRelayOnly(patched, { replaceAny }), patched);
});

test("is idempotent when the explicit-relay guard is already present", () => {
  const once = patchBrowserRelayOnly(source, { replaceAny });
  assert.equal(patchBrowserRelayOnly(once, { replaceAny }), once);
});
