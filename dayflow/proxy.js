#!/usr/bin/env bun

const PORT = 58371;
const UPSTREAM = "https://router.hwqtpa.easypanel.host/v1/chat/completions";
const PATH = "/v1/chat/completions";
const OPENCODE_SESSION = crypto.randomUUID();

function minutesOfDay(time) {
  const match =
    typeof time === "string" &&
    time.trim().match(/^(\d{1,2}):(\d{2}) ([AP]M)$/);
  if (!match) return NaN;
  const [, hour, minute, meridiem] = match;
  const value =
    ((Number(hour) % 12) + (meridiem === "PM" ? 12 : 0)) * 60 + Number(minute);
  return value < 4 * 60 ? value + 24 * 60 : value;
}

// Dayflow's two-step card pass needs a strict schema and exact span rewrite.
// Without thinking, DeepSeek otherwise drops subcategory or repeats old cards.
function addCardContract(text) {
  const observations = text.match(
    /<observations>\s*([\s\S]*?)\s*<\/observations>/,
  );
  if (!observations || text.includes("<final_output_contract>")) return text;
  const stamps = [
    ...observations[1].matchAll(
      /^\[(\d{1,2}:\d{2} [AP]M) - (\d{1,2}:\d{2} [AP]M)\]:/gm,
    ),
  ];
  if (stamps.length === 0) return text;

  const previousJSON = text.match(
    /<previous_cards>\s*([\s\S]*?)\s*<\/previous_cards>/,
  )?.[1];
  let previousCards = [];
  try {
    const parsed = previousJSON ? JSON.parse(previousJSON) : [];
    if (Array.isArray(parsed)) previousCards = parsed;
  } catch {}

  const starts = [
    ...stamps.map((stamp) => stamp[1]),
    ...previousCards.map((card) => card?.startTime),
  ].filter((time) => Number.isFinite(minutesOfDay(time)));
  const ends = [
    ...stamps.map((stamp) => stamp[2]),
    ...previousCards.map((card) => card?.endTime),
  ].filter((time) => Number.isFinite(minutesOfDay(time)));
  if (starts.length === 0 || ends.length === 0) return text;
  const first = starts.reduce((best, time) =>
    minutesOfDay(time) < minutesOfDay(best) ? time : best,
  );
  const last = ends.reduce((best, time) =>
    minutesOfDay(time) > minutesOfDay(best) ? time : best,
  );
  const span = (minutesOfDay(last) - minutesOfDay(first) + 24 * 60) % (24 * 60);
  const cardRule =
    span >= 10
      ? "Every card must last 10–60 minutes; merge any shorter interval (including one copied from previous_cards) into an adjacent card."
      : "Return exactly one card covering the entire span.";
  const coverageCheck =
    span >= 10
      ? "every card is at least 10 minutes"
      : "the single card covers the full span";

  return `${text}

<final_output_contract>
Follow this contract over any conflicting formatting note above.
If this prompt contains a PREVIOUS ATTEMPT FAILED fix note, obey it first and fix that exact validator error.
Return only a JSON array; no code fences, commentary, or trailing text.
Cover the ENTIRE supplied evidence range: the first card MUST start at ${first}, the last card MUST end at ${last}, and every supplied previous card interval and observation interval must be fully covered. Use consecutive cards with no gaps or overlaps where evidence is continuous; preserve a genuine source gap if the inputs contain one. Use every supplied observation, including the newest ones; do not simply echo previous cards and do not omit newer observations.
Previous card boundaries are NOT binding: re-segment the whole span from scratch. ${cardRule}
Every card object MUST include ALL of these keys: startTime (string), endTime (string), category (string), subcategory (non-empty string), title (string), summary (string), detailedSummary (string), distractions (array), appSites (an object with primary and secondary, each a string or null). Never omit subcategory. If you include titleEvidence as described above, include subcategory alongside it.
Keep the response compact: summary at most 2-3 sentences; detailedSummary at most 12 short timestamped lines; titleEvidence at most 3 activities.
Every string value must be valid JSON: escape inner double quotes and write line breaks as \\n.
Before answering, verify: the JSON parses; every required key exists on every card; cards are sorted, non-overlapping, cover all supplied intervals from ${first} through ${last}, and ${coverageCheck}.
</final_output_contract>`;
}

function addTranscriptionContract(text) {
  if (text.includes("<transcription_contract>")) return text;
  const endMatch = text.match(
    /screen recording\s*\([^)]*?\bto\s+(\d{2}:\d{2}:\d{2})\)/,
  );
  const end = endMatch?.[1] ?? "the stated recording end";
  return `${text}

<transcription_contract>
Follow this contract over any conflicting formatting note above.
If this prompt contains a PREVIOUS ATTEMPT FAILED fix note, obey it first.
Return only valid JSON of the form {"segments":[{"start":"HH:MM:SS","end":"HH:MM:SS","description":"..."}]}.
Every segment MUST have end strictly after start. Never emit a segment whose start equals its end.
Segments must be ordered and contiguous from 00:00:00 to ${end}, with no gaps or overlaps.
A screenshot labeled at the exact end time (${end}) illustrates the final interval and must not create its own segment. The final segment must end at ${end}; do not append a zero-duration segment at ${end}.
</transcription_contract>`;
}

function repairTranscriptionContent(content) {
  let raw = content.trim();
  if (raw.startsWith("```")) {
    raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed?.segments)) return null;

  let changed = false;
  const segments = [];
  for (const segment of parsed.segments) {
    if (segment?.start === segment?.end) {
      changed = true;
      const previous = segments.at(-1);
      if (previous) {
        const description =
          typeof segment.description === "string"
            ? segment.description.trim()
            : "";
        if (description) {
          previous.description = [previous.description, description]
            .filter(Boolean)
            .join(" ");
        }
      }
      continue;
    }
    segments.push(segment);
  }
  if (!changed || segments.length === 0) return null;
  return { ...parsed, segments };
}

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
      let repairTranscription = false;

      // Stale opencode-go id shares an exhausted quota; the router pool is live.
      if (body.model === "opencode-go/deepseek-v4.1-flash") {
        body.model = "deepseek-v4.1-flash-pool";
      }

      // DeepSeek 4.1 Flash reasons by default and can spend the whole reply
      // budget on reasoning_content, leaving Dayflow with empty content.
      if (
        typeof body.model === "string" &&
        body.model === "deepseek-v4.1-flash-pool"
      ) {
        body.thinking = { type: "disabled" };

        const cardPart = body.messages
          ?.flatMap((message) =>
            Array.isArray(message.content) ? message.content : [],
          )
          .find(
            (part) =>
              part?.type === "text" &&
              part.text?.includes("<previous_cards>") &&
              part.text.includes("<observations>"),
          );
        if (cardPart) {
          cardPart.text = addCardContract(cardPart.text);
          body.max_tokens = Math.max(12000, Number(body.max_tokens) || 0);
          if (typeof body.temperature === "number") {
            body.temperature = Math.min(body.temperature, 0.3);
          }
        } else {
          const hasImages = body.messages?.some(
            (message) =>
              Array.isArray(message.content) &&
              message.content.some((part) => part?.type === "image_url"),
          );
          if (hasImages) {
            repairTranscription = true;
            const promptPart = body.messages
              .flatMap((message) =>
                Array.isArray(message.content) ? message.content : [],
              )
              .find(
                (part) =>
                  part?.type === "text" &&
                  part.text?.includes("Return JSON only") &&
                  part.text.includes("segments"),
              );
            if (promptPart && Number(body.max_tokens) > 100) {
              promptPart.text = addTranscriptionContract(promptPart.text);
            }
          }
        }
      }

      const headers = {
        "content-type": "application/json",
        accept: "application/json",
      };
      const authorization = request.headers.get("authorization");
      if (authorization) headers.authorization = authorization;
      if (
        typeof body.model === "string" &&
        (body.model.startsWith("opencode-go/") ||
          body.model === "deepseek-v4.1-flash-pool")
      ) {
        headers["x-opencode-session"] = OPENCODE_SESSION;
      }

      const response = await fetch(UPSTREAM, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      const contentType =
        response.headers.get("content-type") ?? "application/json";
      if (repairTranscription && response.status === 200) {
        const raw = await response.text();
        try {
          const payload = JSON.parse(raw);
          for (const choice of payload.choices ?? []) {
            const content = choice?.message?.content;
            if (typeof content !== "string") continue;
            const fixed = repairTranscriptionContent(content);
            if (fixed) choice.message.content = JSON.stringify(fixed);
          }
          return Response.json(payload, { status: 200 });
        } catch {
          return new Response(raw, {
            status: 200,
            headers: { "content-type": contentType },
          });
        }
      }

      return new Response(response.body, {
        status: response.status,
        headers: { "content-type": contentType },
      });
    } catch (error) {
      return Response.json({ error: String(error) }, { status: 502 });
    }
  },
});

console.log(`Dayflow proxy: http://${server.hostname}:${server.port}/v1`);
