/**
 * Serper Web Search Provider
 *
 * POST https://google.serper.dev/search with `X-API-KEY`, using the
 * `WEB_SEARCH_SERPER_API_KEY` environment variable.
 */
import type { AuthStorage } from "@oh-my-pi/pi-ai";
import type { SearchResponse, SearchSource } from "../types";
import { SearchProviderError } from "../types";
import {
  formatQuery,
  GOOGLE_QUERY_SYNTAX,
  parseSearchQuery,
  type StructuredQuery,
} from "../query";
import { clampNumResults, dateToAgeSeconds } from "../utils";
import type { SearchParams } from "./base";
import { SearchProvider } from "./base";
import {
  classifyProviderHttpError,
  normalizeHttpUrl,
  normalizeSearchText,
  readLimitedText,
  withHardTimeout,
} from "./utils";

const SERPER_SEARCH_URL = "https://google.serper.dev/search";
const SERPER_API_KEY_ENV = "WEB_SEARCH_SERPER_API_KEY";
const DEFAULT_NUM_RESULTS = 10;
const MAX_NUM_RESULTS = 100;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_ERROR_BYTES = 8 * 1024;

const RECENCY_TBS: Record<NonNullable<SearchParams["recency"]>, string> = {
  day: "qdr:d",
  week: "qdr:w",
  month: "qdr:m",
  year: "qdr:y",
};

interface SerperSearchBody {
  q: string;
  num: number;
  tbs?: string;
}

interface SerperOrganicResult {
  title?: unknown;
  link?: unknown;
  snippet?: unknown;
  date?: unknown;
}

interface SerperSearchResponse {
  organic?: unknown;
}

function getSerperApiKey(): string | undefined {
  const key = process.env.WEB_SEARCH_SERPER_API_KEY?.trim();
  return key ? key : undefined;
}

function toGoogleDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${month}/${day}/${year}`;
}

/** Map explicit `after:`/`before:` bounds to a Google `tbs` custom date range. */
function buildDateTbs(parsed: StructuredQuery): string | undefined {
  if (!parsed.after && !parsed.before) return undefined;
  const parts = ["cdr:1"];
  if (parsed.after) parts.push(`cd_min:${toGoogleDate(parsed.after)}`);
  if (parsed.before) parts.push(`cd_max:${toGoogleDate(parsed.before)}`);
  return parts.join(",");
}

function buildSerperBody(
  query: string,
  tbs: string | undefined,
  recency: SearchParams["recency"],
  numResults: number,
): SerperSearchBody {
  const resolvedTbs = tbs ?? (recency ? RECENCY_TBS[recency] : undefined);
  const body: SerperSearchBody = { q: query, num: numResults };
  if (resolvedTbs) body.tbs = resolvedTbs;
  return body;
}

async function callSerperSearch(
  apiKey: string,
  body: SerperSearchBody,
  params: SearchParams,
): Promise<SerperSearchResponse> {
  const signal = withHardTimeout(params.signal, params.timeoutMs);
  try {
    const response = await (params.fetch ?? fetch)(SERPER_SEARCH_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-API-KEY": apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!response.ok) {
      const errorText = await readLimitedText(
        response,
        "serper",
        MAX_ERROR_BYTES,
        true,
      );
      const classified = classifyProviderHttpError(
        "serper",
        response.status,
        errorText,
      );
      if (classified) throw classified;
      throw new SearchProviderError(
        "serper",
        `Serper API error (${response.status})`,
        response.status,
      );
    }

    const raw = await readLimitedText(response, "serper", MAX_RESPONSE_BYTES);
    try {
      return JSON.parse(raw) as SerperSearchResponse;
    } catch {
      throw new SearchProviderError(
        "serper",
        "Serper search API returned invalid JSON",
        500,
      );
    }
  } catch (error) {
    if (error instanceof SearchProviderError) throw error;
    if (params.signal?.aborted) throw error;
    if (signal.aborted)
      throw new SearchProviderError("serper", "Serper search timed out.", 504);
    throw new SearchProviderError("serper", "Serper search failed", 503);
  }
}

/** Execute Serper web search. */
export async function searchSerper(
  params: SearchParams,
): Promise<SearchResponse> {
  const apiKey = getSerperApiKey();
  if (!apiKey) {
    throw new SearchProviderError(
      "serper",
      `Serper API key not configured. Set ${SERPER_API_KEY_ENV}.`,
    );
  }

  const numResults = Math.floor(
    clampNumResults(
      params.numSearchResults ?? params.limit,
      DEFAULT_NUM_RESULTS,
      MAX_NUM_RESULTS,
    ),
  );
  const parsed = params.parsedQuery ?? parseSearchQuery(params.query);
  let query = params.query;
  let tbs: string | undefined;
  if (parsed.hasDirectives) {
    // Serper forwards Google operators; absolute date bounds move to `tbs`.
    tbs = buildDateTbs(parsed);
    query = formatQuery(
      parsed,
      tbs ? { ...GOOGLE_QUERY_SYNTAX, dateRange: false } : GOOGLE_QUERY_SYNTAX,
    );
  }

  const data = await callSerperSearch(
    apiKey,
    buildSerperBody(query, tbs, params.recency, numResults),
    params,
  );

  if (!Array.isArray(data.organic)) {
    throw new SearchProviderError(
      "serper",
      "Serper search API returned an unexpected response shape",
      500,
    );
  }

  const sources: SearchSource[] = [];
  const seen = new Set<string>();
  for (const entry of data.organic as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const result = entry as SerperOrganicResult;
    const url = normalizeHttpUrl(result.link);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const publishedDate = normalizeSearchText(result.date);
    sources.push({
      title: normalizeSearchText(result.title) ?? url,
      url,
      snippet: normalizeSearchText(result.snippet),
      publishedDate,
      ageSeconds: dateToAgeSeconds(publishedDate),
    });
  }

  return {
    provider: "serper",
    sources: sources.slice(0, numResults),
    authMode: "api_key",
  };
}

/** Search provider for Serper web search. */
export class SerperProvider extends SearchProvider {
  readonly id = "serper";
  readonly label = "Serper";

  /** Serper is admitted only when its API key is configured in the environment. */
  isAvailable(_authStorage: AuthStorage): boolean {
    return getSerperApiKey() !== undefined;
  }

  search(params: SearchParams): Promise<SearchResponse> {
    return searchSerper(params);
  }
}
