/** Shortest normalized number we trust. Shorter strings match too much unrelated text. */
export const MIN_PART_NUMBER_LENGTH = 5;

/** Characters that may sit inside a part number written with spacing, e.g. "06A 115 561 B". */
const INNER_SEPARATORS = new Set([' ', '-', '.', '/']);
/** Marks a position where a match must not continue (line break, comma, etc.). */
const HARD_BREAK = '\u0000';

const ALPHANUMERIC = /[A-Z0-9]/;

/** Uppercases and strips everything except A-Z and 0-9: "06a-115 561.B" -> "06A115561B". */
export function normalizePartNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isLongEnoughWithDigit(normalized: string): boolean {
  return normalized.length >= MIN_PART_NUMBER_LENGTH && /\d/.test(normalized);
}

interface NormalizedText {
  readonly text: string;
  /** For each character of `text`, its index in the original string (-1 for hard breaks). */
  readonly originalIndex: readonly number[];
}

function normalizeWithPositions(original: string): NormalizedText {
  const upper = original.toUpperCase();
  const chars: string[] = [];
  const originalIndex: number[] = [];

  for (let index = 0; index < upper.length; index += 1) {
    const char = upper[index];
    if (ALPHANUMERIC.test(char)) {
      chars.push(char);
      originalIndex.push(index);
    } else if (!INNER_SEPARATORS.has(char) && chars.at(-1) !== HARD_BREAK) {
      chars.push(HARD_BREAK);
      originalIndex.push(-1);
    }
  }
  return { text: chars.join(''), originalIndex };
}

function isAlphanumericAt(original: string, index: number): boolean {
  return (
    index >= 0 &&
    index < original.length &&
    ALPHANUMERIC.test(original[index].toUpperCase())
  );
}

/** Where a part number sits in the original text; `end` is exclusive. */
export interface TextRange {
  readonly start: number;
  readonly end: number;
}

/**
 * Finds every place where `partNumber` appears in `text` as a standalone token, ignoring
 * case and spaces/dashes/dots/slashes inside the number. Matches never sit inside a longer
 * alphanumeric token and never span a line break or other punctuation.
 */
export function locatePartNumber(
  text: string,
  partNumber: string,
): readonly TextRange[] {
  const target = normalizePartNumber(partNumber);
  if (!isLongEnoughWithDigit(target) || text.length === 0) return [];

  const { text: normalized, originalIndex } = normalizeWithPositions(text);
  const ranges: TextRange[] = [];

  let from = 0;
  for (;;) {
    const position = normalized.indexOf(target, from);
    if (position === -1) return ranges;

    const start = originalIndex[position];
    const last = originalIndex[position + target.length - 1];
    if (
      !isAlphanumericAt(text, start - 1) &&
      !isAlphanumericAt(text, last + 1)
    ) {
      ranges.push({ start, end: last + 1 });
    }
    from = position + 1;
  }
}

/** True when `partNumber` appears in `text` as a standalone token. */
export function findPartNumber(text: string, partNumber: string): boolean {
  return locatePartNumber(text, partNumber).length > 0;
}
