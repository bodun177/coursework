import { z } from 'zod';
import {
  type SearchOptions,
  type SearchProvider,
  type SearchResult,
  SearchError,
} from './search.types.js';

const TAVILY_ENDPOINT = 'https://api.tavily.com/search';
const REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RESULTS = 5;
const MIN_RESULTS = 1;
const MAX_RESULTS = 20;

const responseSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      content: z.string(),
      score: z.number(),
      raw_content: z.string().nullable().optional(),
    }),
  ),
});

const STATUS_MESSAGES: Readonly<Record<number, string>> = {
  401: 'Tavily rejected the API key',
  429: 'Tavily rate limit reached, try again shortly',
  432: 'Tavily plan limit exceeded',
  433: 'Tavily pay-as-you-go limit exceeded',
};

function validate(query: string, maxResults: number): void {
  if (query.trim().length === 0) {
    throw new SearchError('Search query must not be empty');
  }
  if (
    !Number.isInteger(maxResults) ||
    maxResults < MIN_RESULTS ||
    maxResults > MAX_RESULTS
  ) {
    throw new SearchError(
      `maxResults must be an integer from ${MIN_RESULTS} to ${MAX_RESULTS}`,
    );
  }
}

function buildBody(query: string, maxResults: number, options: SearchOptions) {
  return {
    query: query.trim(),
    search_depth: 'basic',
    max_results: maxResults,
    include_raw_content: options.includeRawContent ? 'text' : false,
    ...(options.includeDomains?.length
      ? { include_domains: options.includeDomains }
      : {}),
    ...(options.excludeDomains?.length
      ? { exclude_domains: options.excludeDomains }
      : {}),
  };
}

export class TavilySearchProvider implements SearchProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async search(
    query: string,
    options: SearchOptions = {},
    signal?: AbortSignal,
  ): Promise<readonly SearchResult[]> {
    const maxResults = options.maxResults ?? DEFAULT_MAX_RESULTS;
    validate(query, maxResults);

    const response = await this.send(
      buildBody(query, maxResults, options),
      signal,
    );
    if (!response.ok) {
      const message =
        STATUS_MESSAGES[response.status] ??
        `Tavily request failed with status ${response.status}`;
      throw new SearchError(message, response.status);
    }

    const parsed = responseSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (!parsed.success) {
      throw new SearchError(
        'Tavily returned a response with an unexpected shape',
      );
    }

    return parsed.data.results.map((item) => ({
      url: item.url,
      title: item.title,
      content: item.content,
      score: item.score,
      ...(item.raw_content ? { rawContent: item.raw_content } : {}),
    }));
  }

  private async send(body: unknown, signal?: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    try {
      return await this.fetchFn(TAVILY_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      throw new SearchError(`Tavily request could not be sent: ${reason}`);
    }
  }
}

/** Used when TAVILY_API_KEY is not set: the app starts, but searching explains why it cannot. */
export class UnconfiguredSearchProvider implements SearchProvider {
  search(_query: string): Promise<readonly SearchResult[]> {
    return Promise.reject(
      new SearchError(
        'Web search is not configured: set TAVILY_API_KEY in .env',
      ),
    );
  }
}
