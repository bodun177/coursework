import { findPartNumber, normalizePartNumber } from './part-number.js';

describe('normalizePartNumber', () => {
  it.each([
    ['06A 115 561 B', '06A115561B'],
    ['06a-115-561-b', '06A115561B'],
    ['W 712/95', 'W71295'],
    ['OC 90', 'OC90'],
    ['  1K0.615.301.AA ', '1K0615301AA'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizePartNumber(input)).toBe(expected);
  });

  it('returns an empty string when nothing alphanumeric is left', () => {
    expect(normalizePartNumber(' - / . ')).toBe('');
  });
});

describe('findPartNumber', () => {
  it('finds an exact number', () => {
    expect(findPartNumber('Oil filter 06A115561B in stock', '06A115561B')).toBe(
      true,
    );
  });

  it('finds a number written with different spacing, dashes and case', () => {
    expect(findPartNumber('OEM: 06a 115 561 b', '06A115561B')).toBe(true);
    expect(findPartNumber('OEM: 06A-115-561-B', '06A 115 561 B')).toBe(true);
  });

  it('does not match inside a longer alphanumeric token', () => {
    expect(findPartNumber('Part X06A115561B', '06A115561B')).toBe(false);
    expect(findPartNumber('Part 06A115561B2', '06A115561B')).toBe(false);
  });

  it('does not match across a line break or other punctuation', () => {
    expect(findPartNumber('06A 115\n561 B', '06A115561B')).toBe(false);
    expect(findPartNumber('06A115, 561B', '06A115561B')).toBe(false);
  });

  it('finds the number later in the text after a failed earlier candidate', () => {
    expect(findPartNumber('X06A115561B ... 06A115561B', '06A115561B')).toBe(
      true,
    );
  });

  it('rejects numbers that are too short or have no digit', () => {
    expect(findPartNumber('A1 B2 C3', 'A1')).toBe(false);
    expect(findPartNumber('FILTER OIL', 'FILTER')).toBe(false);
  });

  it('returns false for empty text', () => {
    expect(findPartNumber('', '06A115561B')).toBe(false);
  });
});
