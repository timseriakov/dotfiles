const SERPER_WEB_KDL_BLOCK =
  '\t\tmodel "serper" name="Serper" {\n' +
  "\t\t\treasoning #false\n" +
  '\t\t\tinput "text"\n' +
  "\t\t\tcost input=0 output=0 cache-read=0 cache-write=0\n" +
  "\t\t\tlimits\n" +
  "\t\t\tsupports-tools #false\n" +
  "\t\t}\n";

export function createSerperPatches({ insertAfter }) {
  function patchSerperProvider(content) {
    return insertAfter(
      content,
      '\ttavily: () => import("./providers/tavily").then(m => new m.TavilyProvider()),\n',
      '\tserper: () => import("./providers/serper").then(m => new m.SerperProvider()),\n',
      "register Serper web search provider",
    ).content;
  }

  function patchSerperProviderTypes(content) {
    return insertAfter(
      content,
      '\ttavily: "Tavily",\n',
      '\tserper: "Serper",\n',
      "label Serper web search provider",
    ).content;
  }

  function patchSerperWebKdl(content) {
    return insertAfter(
      content,
      '\t\tmodel "keenable" name="Keenable" {\n' +
        "\t\t\treasoning #false\n" +
        '\t\t\tinput "text"\n' +
        "\t\t\tcost input=0 output=0 cache-read=0 cache-write=0\n" +
        "\t\t\tlimits\n" +
        "\t\t\tsupports-tools #false\n" +
        "\t\t}\n",
      SERPER_WEB_KDL_BLOCK,
      "add Serper to web provider source rules",
    ).content;
  }

  function patchSerperRulesJson(content) {
    const rules = JSON.parse(content);
    const models = rules?.providers?.web?.seed?.models;
    if (!Array.isArray(models)) {
      throw new Error(
        "Patch 'register Serper web catalog model' expected rules.providers.web.seed.models. Upstream source changed.",
      );
    }
    if (models.some((model) => model?.id === "serper")) return content;
    const template = models.find((model) => model?.id === "keenable");
    if (
      !template ||
      template.api !== "web-search" ||
      template.provider !== "web"
    ) {
      throw new Error(
        "Patch 'register Serper web catalog model' expected the web/keenable seed model as template. Upstream source changed.",
      );
    }
    models.splice(models.indexOf(template) + 1, 0, {
      ...template,
      id: "serper",
      name: "Serper",
    });
    return JSON.stringify(rules);
  }

  function patchSerperModelsJson(content) {
    const data = JSON.parse(content);
    const providers = data?.providers;
    const nodes = data?.nodes;
    const keys = data?.keys;
    if (
      data?.version !== 1 ||
      !Array.isArray(providers) ||
      !Array.isArray(nodes) ||
      !Array.isArray(keys)
    ) {
      throw new Error(
        "Patch 'register Serper web runtime model' expected compact model catalog v1. Upstream source changed.",
      );
    }
    const web = providers.find((provider) => provider?.[0] === "web");
    const rows = web?.[2];
    if (!Array.isArray(rows)) {
      throw new Error(
        "Patch 'register Serper web runtime model' expected providers.web rows. Upstream source changed.",
      );
    }
    if (rows.some((row) => row?.[0] === "serper")) return content;
    const keenable = rows.find((row) => row?.[0] === "keenable");
    const encoded = keenable?.[1];
    const node =
      Array.isArray(encoded) && typeof encoded[0] === "number"
        ? nodes[encoded[0]]
        : undefined;
    if (
      !Array.isArray(node) ||
      node[0] !== 0 ||
      !Array.isArray(node[1]) ||
      node[1].length % 2 !== 0
    ) {
      throw new Error(
        "Patch 'register Serper web runtime model' expected web/keenable model row. Upstream source changed.",
      );
    }
    const nameKey = keys.indexOf("name");
    const props = node[1].slice();
    let renamed = false;
    for (let i = 0; i < props.length; i += 2) {
      if (props[i] === nameKey && typeof props[i + 1] === "string") {
        props[i + 1] = "Serper";
        renamed = true;
        break;
      }
    }
    if (nameKey < 0 || !renamed) {
      throw new Error(
        "Patch 'register Serper web runtime model' expected keenable name field. Upstream source changed.",
      );
    }
    const serperNode = nodes.length;
    nodes.push([
      node[0],
      props,
      node[2],
      Array.isArray(node[3]) ? node[3].slice() : node[3],
    ]);
    rows.splice(rows.indexOf(keenable) + 1, 0, ["serper", [serperNode]]);
    // The precomputed slice digest no longer matches the modified web rows.
    if (data.providerHashes && typeof data.providerHashes === "object") {
      delete data.providerHashes.web;
    }
    return JSON.stringify(data);
  }

  return {
    patchSerperProvider,
    patchSerperProviderTypes,
    patchSerperWebKdl,
    patchSerperRulesJson,
    patchSerperModelsJson,
  };
}
