import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { SearchError } from '../search/search.types.js';
import { PartImageController } from './part-image.controller.js';
import type { PartImageService } from './part-image.service.js';

function controllerWith(find: PartImageService['find']): PartImageController {
  return new PartImageController({ find } as PartImageService);
}

describe('PartImageController', () => {
  it('returns the pictures found for the brand and number', async () => {
    const find = vi.fn(async () => ['https://img.example.com/a.jpg']);

    const result = await controllerWith(find).partImage(
      'Bosch',
      '0 986 494 351',
    );

    expect(result).toEqual({ images: ['https://img.example.com/a.jpg'] });
    expect(find).toHaveBeenCalledWith('Bosch', '0 986 494 351');
  });

  it('trims the brand and the number before searching', async () => {
    const find = vi.fn(async () => []);

    await controllerWith(find).partImage('  Bosch ', ' 0 986 494 351 ');

    expect(find).toHaveBeenCalledWith('Bosch', '0 986 494 351');
  });

  it.each([
    ['missing brand', undefined, '0 986 494 351'],
    ['empty brand', '   ', '0 986 494 351'],
    ['missing number', 'Bosch', undefined],
    ['too short number', 'Bosch', 'ab'],
    ['too long number', 'Bosch', 'x'.repeat(41)],
    ['too long brand', 'B'.repeat(61), '0 986 494 351'],
    ['array instead of text', ['Bosch', 'Audi'], '0 986 494 351'],
  ])('rejects %s without searching', async (_name, brand, number) => {
    const find = vi.fn(async () => []);

    await expect(
      controllerWith(find).partImage(brand, number),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(find).not.toHaveBeenCalled();
  });

  it('hides search failures behind a generic bad-gateway error', async () => {
    const find = vi.fn(async () => {
      throw new SearchError('Tavily rejected the API key tvly-secret');
    });

    const failure = controllerWith(find).partImage('Bosch', '0 986 494 351');

    await expect(failure).rejects.toBeInstanceOf(BadGatewayException);
    await expect(failure).rejects.not.toThrow(/tvly-secret/);
  });
});
