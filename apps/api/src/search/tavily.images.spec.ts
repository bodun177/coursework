import { parseRequestBody } from '../test-support/request-body.js';
import { SearchError } from './search.types.js';
import {
  TavilySearchProvider,
  UnconfiguredSearchProvider,
} from './tavily.provider.js';

type FetchFn = typeof fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('TavilySearchProvider.searchImages', () => {
  it('asks Tavily for images with a single result and returns them in order', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse({
        results: [],
        images: [
          'https://img.example.com/a.jpg',
          'https://img.example.com/b.png',
        ],
      }),
    );

    const images = await new TavilySearchProvider('key', fetchFn).searchImages(
      'BOSCH 0 986 494 351',
    );

    expect(images).toEqual([
      'https://img.example.com/a.jpg',
      'https://img.example.com/b.png',
    ]);
    expect(parseRequestBody(fetchFn.mock.calls[0][1])).toEqual({
      query: 'BOSCH 0 986 494 351',
      search_depth: 'basic',
      max_results: 1,
      include_raw_content: false,
      include_images: true,
    });
  });

  it('keeps only absolute http(s) URLs and caps how many it returns', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse({
        results: [],
        images: [
          'javascript:alert(1)',
          'data:image/png;base64,AAAA',
          '/relative.jpg',
          'https://img.example.com/1.jpg',
          'http://img.example.com/2.jpg',
          'https://img.example.com/3.jpg',
          'https://img.example.com/4.jpg',
          'https://img.example.com/5.jpg',
          'https://img.example.com/6.jpg',
        ],
      }),
    );

    const images = await new TavilySearchProvider('key', fetchFn).searchImages(
      'x y',
    );

    expect(images).toEqual([
      'https://img.example.com/1.jpg',
      'http://img.example.com/2.jpg',
      'https://img.example.com/3.jpg',
      'https://img.example.com/4.jpg',
      'https://img.example.com/5.jpg',
    ]);
  });

  it('returns nothing when the response has no images', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse({ results: [] }));

    const images = await new TavilySearchProvider('key', fetchFn).searchImages(
      'x y',
    );

    expect(images).toEqual([]);
  });

  it('rejects an empty query without calling Tavily', async () => {
    const fetchFn = vi.fn<FetchFn>();

    await expect(
      new TavilySearchProvider('key', fetchFn).searchImages('   '),
    ).rejects.toBeInstanceOf(SearchError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('turns a failed request into a SearchError', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse({}, 429));

    await expect(
      new TavilySearchProvider('key', fetchFn).searchImages('x y'),
    ).rejects.toThrow(/rate limit/i);
  });

  it('explains why an unconfigured provider cannot search images', async () => {
    await expect(
      new UnconfiguredSearchProvider().searchImages('x y'),
    ).rejects.toThrow(/TAVILY_API_KEY/);
  });
});
