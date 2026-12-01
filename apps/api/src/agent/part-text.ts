/**
 * The TecDoc catalog names its parts in Russian ("Масляный фильтр"), but the seller may type
 * Ukrainian ("оливний фільтр"). Words are reduced to stems that appear in the Russian names.
 * The web app has the same rules for its own part search (web/src/lookup/search-text.ts).
 */

const CHAR_MAP: Readonly<Record<string, string>> = {
  і: 'и',
  ї: 'и',
  є: 'е',
  ґ: 'г',
  "'": '',
  ʼ: '',
  '’': '',
};

/** Word beginnings (Ukrainian or Russian) mapped to the stem used in catalog names. */
const STEM_DICTIONARY: readonly (readonly [prefix: string, stem: string])[] = [
  ['оливн', 'масл'],
  ['масл', 'масл'],
  ['гальм', 'тормоз'],
  ['тормоз', 'тормоз'],
  ['паливн', 'топлив'],
  ['топлив', 'топлив'],
  ['повітр', 'воздуш'],
  ['воздуш', 'воздуш'],
  ['ремін', 'ремен'],
  ['ремен', 'ремен'],
  ['свічк', 'свеч'],
  ['свеч', 'свеч'],
  ['підшипн', 'подшипн'],
  ['радіатор', 'радиатор'],
  ['охолодж', 'охлажд'],
  ['стартер', 'стартер'],
  ['генератор', 'генератор'],
  ['амортизатор', 'амортизатор'],
];

/** Words this long or longer lose their last letter, so endings do not block a match. */
const TRIM_FROM_LENGTH = 6;

function mapChars(word: string): string {
  return word.replace(/[іїєґ'ʼ’]/g, (char) => CHAR_MAP[char] ?? char);
}

function stemOf(word: string): string {
  const entry = STEM_DICTIONARY.find(([prefix]) => word.startsWith(prefix));
  if (entry) return entry[1];

  const mapped = mapChars(word);
  return mapped.length >= TRIM_FROM_LENGTH ? mapped.slice(0, -1) : mapped;
}

/** Turns the seller's words into stems that can be looked for in catalog product names. */
export function toSearchStems(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean).map(stemOf);
}

/** True when every stem appears in the text (case-insensitive); no stems match everything. */
export function matchesStems(text: string, stems: readonly string[]): boolean {
  const haystack = text.toLowerCase();
  return stems.every((stem) => haystack.includes(stem));
}
