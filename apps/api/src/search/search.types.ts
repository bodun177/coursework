/** Provider-neutral web search types. */

export interface SearchResult {
  readonly url: string;
  readonly title: string;
  /** Short relevant excerpt chosen by the provider. */
  readonly content: string;
  /** Full page text, present only when requested via `includeRawContent`. */
  readonly rawContent?: string;
  readonly score: number;
}

export interface SearchOptions {
  /** 1..20, default 5. */
  readonly maxResults?: number;
  readonly includeRawContent?: boolean;
  readonly includeDomains?: readonly string[];
  readonly excludeDomains?: readonly string[];
}

export interface SearchProvider {
  search(
    query: string,
    options?: SearchOptions,
    signal?: AbortSignal,
  ): Promise<readonly SearchResult[]>;
}

/** Finds pictures on the web for a text query. The pictures are not verified. */
export interface ImageSearchProvider {
  /** Absolute http(s) image URLs, best match first. */
  searchImages(query: string, signal?: AbortSignal): Promise<readonly string[]>;
}

/** Injection token for the configured SearchProvider. */
export const SEARCH_PROVIDER = Symbol('SEARCH_PROVIDER');

/** Injection token for the configured ImageSearchProvider. */
export const IMAGE_SEARCH_PROVIDER = Symbol('IMAGE_SEARCH_PROVIDER');

export class SearchError extends Error {
  override readonly name = 'SearchError';

  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
