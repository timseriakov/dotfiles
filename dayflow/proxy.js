#!/usr/bin/env bun

const PORT = 58371;
const UPSTREAM = "https://router.hwqtpa.easypanel.host/v1/chat/completions";
const PATH = "/v1/chat/completions";
const OPENCODE_SESSION = crypto.randomUUID();

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(request) {
    if (request.method !== "POST" || new URL(request.url).pathname !== PATH) {
      return new Response("Not found", { status: 404 });
    }

    try {
      const body = await request.json();
      body.stream = false;

      // DeepSeek 4.1 Flash reasons by default and can spend the whole reply
      // budget on reasoning_content, leaving Dayflow with empty content.
      if (
        typeof body.model === "string" &&
        body.model.startsWith("opencode-go/deepseek-v4.1-flash")
      ) {
        body.thinking = { type: "disabled" };
      }

      const headers = {
        "content-type": "application/json",
        accept: "application/json",
      };
      const authorization = request.headers.get("authorization");
      if (authorization) headers.authorization = authorization;
      if (
        typeof body.model === "string" &&
        body.model.startsWith("opencode-go/")
      ) {
        headers["x-opencode-session"] = OPENCODE_SESSION;
      }

      const response = await fetch(UPSTREAM, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      return new Response(response.body, {
        status: response.status,
        headers: {
          "content-type":
            response.headers.get("content-type") ?? "application/json",
        },
      });
    } catch (error) {
      return Response.json({ error: String(error) }, { status: 502 });
    }
  },
});

console.log(`Dayflow proxy: http://${server.hostname}:${server.port}/v1`);
