import { parseRequestBody } from '../test-support/request-body.js';
import { SearchError } from './search.types.js';
import {
  TavilySearchProvider,
  UnconfiguredSearchProvider,
} from './tavily.provider.js';

type FetchFn = typeof fetch;

const API_KEY = 'tvly-test-key';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const TAVILY_OK = {
  query: 'OC90 oil filter',
  results: [
    {
      title: 'MANN OC90',
      url: 'https://shop.example.com/oc90',
      content: 'Oil filter OC 90 fits AUDI A4 1.9 TDI',
      score: 0.91,
      raw_content: 'Full page text with OC 90 and 06A115561B',
    },
  ],
  images: [],
  response_time: 0.8,
};

describe('TavilySearchProvider', () => {
  it('posts the query with bearer auth and basic depth', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse(TAVILY_OK));

    await new TavilySearchProvider(API_KEY, fetchFn).search('OC90 oil filter');

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.tavily.com/search');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer tvly-test-key',
    );
    expect(parseRequestBody(init)).toEqual({
      query: 'OC90 oil filter',
      search_depth: 'basic',
      max_results: 5,
      include_raw_content: false,
    });
  });

  it('passes options: result count, raw page text and domain filters', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse(TAVILY_OK));

    await new TavilySearchProvider(API_KEY, fetchFn).search('OC90', {
      maxResults: 10,
      includeRawContent: true,
      includeDomains: ['mann-filter.com'],
      excludeDomains: ['forum.example.com'],
    });

    expect(parseRequestBody(fetchFn.mock.calls[0][1])).toEqual({
      query: 'OC90',
      search_depth: 'basic',
      max_results: 10,
      include_raw_content: 'text',
      include_domains: ['mann-filter.com'],
      exclude_domains: ['forum.example.com'],
    });
  });

  it('maps results to SearchResult objects', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse(TAVILY_OK));

    const results = await new TavilySearchProvider(API_KEY, fetchFn).search(
      'OC90',
      { includeRawContent: true },
    );

    expect(results).toEqual([
      {
        title: 'MANN OC90',
        url: 'https://shop.example.com/oc90',
        content: 'Oil filter OC 90 fits AUDI A4 1.9 TDI',
        rawContent: 'Full page text with OC 90 and 06A115561B',
        score: 0.91,
      },
    ]);
  });

  it('rejects an empty query and an out-of-range result count before calling the API', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse(TAVILY_OK));
    const provider = new TavilySearchProvider(API_KEY, fetchFn);

    await expect(provider.search('   ')).rejects.toThrow(SearchError);
    await expect(provider.search('OC90', { maxResults: 0 })).rejects.toThrow(
      SearchError,
    );
    await expect(provider.search('OC90', { maxResults: 21 })).rejects.toThrow(
      SearchError,
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [401, /key/i],
    [429, /limit/i],
    [432, /limit/i],
  ])('explains HTTP %i in a SearchError', async (status, pattern) => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse({ detail: { error: 'nope' } }, status),
    );

    const error = await new TavilySearchProvider(API_KEY, fetchFn)
      .search('OC90')
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SearchError);
    expect((error as SearchError).status).toBe(status);
    expect((error as SearchError).message).toMatch(pattern);
    expect((error as SearchError).message).not.toContain(API_KEY);
  });

  it('wraps network failures and malformed responses in SearchError', async () => {
    const failing = vi.fn<FetchFn>(async () => {
      throw new TypeError('fetch failed');
    });
    const malformed = vi.fn<FetchFn>(async () => jsonResponse({ nope: true }));

    await expect(
      new TavilySearchProvider(API_KEY, failing).search('OC90'),
    ).rejects.toThrow(SearchError);
    await expect(
      new TavilySearchProvider(API_KEY, malformed).search('OC90'),
    ).rejects.toThrow(SearchError);
  });
});

describe('UnconfiguredSearchProvider', () => {
  it('fails with a clear message naming the missing key', async () => {
    await expect(
      new UnconfiguredSearchProvider().search('OC90'),
    ).rejects.toThrow(/TAVILY_API_KEY/);
  });
});
