import { z } from 'zod';
import {
  type ImageSearchProvider,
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

const IMAGE_SEARCH_RESULTS = 1;
const MAX_IMAGES = 5;

const imagesResponseSchema = z.object({
  images: z.array(z.unknown()).optional(),
});

/** Only plain web addresses: never javascript:, data: or relative paths. */
function isWebUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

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

export class TavilySearchProvider
  implements SearchProvider, ImageSearchProvider
{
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

    const parsed = responseSchema.safeParse(
      await this.post(buildBody(query, maxResults, options), signal),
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

  async searchImages(
    query: string,
    signal?: AbortSignal,
  ): Promise<readonly string[]> {
    validate(query, IMAGE_SEARCH_RESULTS);

    const parsed = imagesResponseSchema.safeParse(
      await this.post(
        { ...buildBody(query, IMAGE_SEARCH_RESULTS, {}), include_images: true },
        signal,
      ),
    );
    if (!parsed.success) {
      throw new SearchError(
        'Tavily returned a response with an unexpected shape',
      );
    }

    return (parsed.data.images ?? [])
      .filter((image): image is string => typeof image === 'string')
      .filter(isWebUrl)
      .slice(0, MAX_IMAGES);
  }

  /** Sends one request and returns the decoded JSON body, or throws a SearchError. */
  private async post(body: unknown, signal?: AbortSignal): Promise<unknown> {
    const response = await this.send(body, signal);
    if (!response.ok) {
      const message =
        STATUS_MESSAGES[response.status] ??
        `Tavily request failed with status ${response.status}`;
      throw new SearchError(message, response.status);
    }
    return response.json().catch(() => null);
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
export class UnconfiguredSearchProvider
  implements SearchProvider, ImageSearchProvider
{
  search(_query: string): Promise<readonly SearchResult[]> {
    return Promise.reject(this.notConfigured());
  }

  searchImages(_query: string): Promise<readonly string[]> {
    return Promise.reject(this.notConfigured());
  }

  private notConfigured(): SearchError {
    return new SearchError(
      'Web search is not configured: set TAVILY_API_KEY in .env',
    );
  }
}
