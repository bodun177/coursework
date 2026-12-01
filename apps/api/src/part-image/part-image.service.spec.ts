import type { ImageSearchProvider } from '../search/search.types.js';
import { SearchError } from '../search/search.types.js';
import { PartImageService } from './part-image.service.js';

function provider(
  impl: ImageSearchProvider['searchImages'],
): ImageSearchProvider & { searchImages: ReturnType<typeof vi.fn> } {
  return { searchImages: vi.fn(impl) };
}

describe('PartImageService', () => {
  it('searches for the brand and the number together', async () => {
    const images = provider(async () => ['https://img.example.com/a.jpg']);

    const result = await new PartImageService(images).find(
      'Bosch',
      '0 986 494 351',
    );

    expect(result).toEqual(['https://img.example.com/a.jpg']);
    expect(images.searchImages).toHaveBeenCalledWith(
      'Bosch 0 986 494 351',
      expect.anything(),
    );
  });

  it('answers a repeat of the same part from memory, ignoring case and spacing', async () => {
    const images = provider(async () => ['https://img.example.com/a.jpg']);
    const service = new PartImageService(images);

    await service.find('Bosch', '0 986 494 351');
    await service.find('  BOSCH ', '0986494351');

    expect(images.searchImages).toHaveBeenCalledTimes(1);
  });

  it('remembers that a part has no picture, so it is not searched again', async () => {
    const images = provider(async () => []);
    const service = new PartImageService(images);

    expect(await service.find('Bosch', '0 986 494 351')).toEqual([]);
    expect(await service.find('Bosch', '0 986 494 351')).toEqual([]);

    expect(images.searchImages).toHaveBeenCalledTimes(1);
  });

  it('shares one search between simultaneous requests for the same part', async () => {
    let release: (urls: string[]) => void = () => {};
    const images = provider(
      () =>
        new Promise<string[]>((resolve) => {
          release = resolve;
        }),
    );
    const service = new PartImageService(images);

    const first = service.find('Bosch', 'F 026 407 006');
    const second = service.find('Bosch', 'F 026 407 006');
    release(['https://img.example.com/a.jpg']);

    expect(await first).toEqual(['https://img.example.com/a.jpg']);
    expect(await second).toEqual(['https://img.example.com/a.jpg']);
    expect(images.searchImages).toHaveBeenCalledTimes(1);
  });

  it('does not remember a failure: the next request tries again', async () => {
    let calls = 0;
    const images = provider(async () => {
      calls += 1;
      if (calls === 1) throw new SearchError('Tavily rate limit reached');
      return ['https://img.example.com/a.jpg'];
    });
    const service = new PartImageService(images);

    await expect(service.find('Bosch', 'F 026 407 006')).rejects.toBeInstanceOf(
      SearchError,
    );
    expect(await service.find('Bosch', 'F 026 407 006')).toEqual([
      'https://img.example.com/a.jpg',
    ]);
  });

  it('forgets the oldest part when the memory is full', async () => {
    const images = provider(async () => ['https://img.example.com/a.jpg']);
    const service = new PartImageService(images, { maxEntries: 2 });

    await service.find('A', '111 111');
    await service.find('B', '222 222');
    await service.find('C', '333 333');
    await service.find('A', '111 111');

    expect(images.searchImages).toHaveBeenCalledTimes(4);
  });

  it('searches again once a remembered answer is too old', async () => {
    let now = 1_000;
    const images = provider(async () => ['https://img.example.com/a.jpg']);
    const service = new PartImageService(images, {
      ttlMs: 500,
      now: () => now,
    });

    await service.find('Bosch', '0 986 494 351');
    now += 501;
    await service.find('Bosch', '0 986 494 351');

    expect(images.searchImages).toHaveBeenCalledTimes(2);
  });
});
