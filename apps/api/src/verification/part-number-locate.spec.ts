import { locatePartNumber } from './part-number.js';

describe('locatePartNumber', () => {
  it('returns the range of every standalone occurrence', () => {
    const text = 'A 06A115561B and 06A 115 561 B';

    const ranges = locatePartNumber(text, '06A115561B');

    expect(ranges.map(({ start, end }) => text.slice(start, end))).toEqual([
      '06A115561B',
      '06A 115 561 B',
    ]);
  });

  it('skips occurrences inside longer tokens', () => {
    const text = 'X06A115561B then 06A115561B';

    const ranges = locatePartNumber(text, '06A115561B');

    expect(ranges.map(({ start, end }) => text.slice(start, end))).toEqual([
      '06A115561B',
    ]);
    expect(ranges[0].start).toBe(text.lastIndexOf('06A115561B'));
  });

  it('returns an empty list when the number is absent or unusable', () => {
    expect(locatePartNumber('nothing here', '06A115561B')).toEqual([]);
    expect(locatePartNumber('A1 A1', 'A1')).toEqual([]);
    expect(locatePartNumber('', '06A115561B')).toEqual([]);
  });
});
