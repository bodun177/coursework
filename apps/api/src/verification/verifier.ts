import {
  locatePartNumber,
  MIN_PART_NUMBER_LENGTH,
  normalizePartNumber,
  type TextRange,
} from './part-number.js';
import type {
  SourcePage,
  VehicleDescription,
  VerificationResult,
  VerifiedSource,
} from './verification.types.js';

/** Second-level labels used under country domains, e.g. "co" in "example.co.uk". */
const SECOND_LEVEL_LABELS = new Set(['co', 'com', 'org', 'net', 'gov', 'ac']);
const COUNTRY_TLD_LENGTH = 2;
const MIN_INDEPENDENT_DOMAINS = 2;
/** The vehicle must be named within this many characters of the number. */
const CONTEXT_WINDOW = 300;
const SNIPPET_PADDING = 100;
const MAX_SNIPPET_LENGTH = 300;

/** Site domain used to decide whether two pages are independent sources. */
export function registrableDomain(url: string): string | null {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }

  const labels = hostname.split('.').filter(Boolean);
  if (labels.length < 2) return null;

  const tld = labels.at(-1) ?? '';
  const second = labels.at(-2) ?? '';
  const useThreeLabels =
    labels.length >= 3 &&
    tld.length === COUNTRY_TLD_LENGTH &&
    SECOND_LEVEL_LABELS.has(second);

  return labels.slice(useThreeLabels ? -3 : -2).join('.');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWord(text: string, word: string): boolean {
  const trimmed = word.trim();
  if (trimmed.length === 0) return false;
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`,
    'iu',
  ).test(text);
}

/** The vehicle counts as mentioned when its make and the first word of its model both appear. */
function mentionsVehicle(text: string, vehicle: VehicleDescription): boolean {
  const modelKeyword = vehicle.model.trim().split(/\s+/)[0] ?? '';
  return containsWord(text, vehicle.make) && containsWord(text, modelKeyword);
}

/**
 * The engine matches only when every one of its words appears ("1.9 TDI" needs both),
 * or when it is written without spaces ("1.9TDI"), which shops often do.
 */
function mentionsEngine(
  text: string,
  engine: string | undefined,
): boolean | null {
  const words = engine?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length === 0) return null;
  return (
    words.every((word) => containsWord(text, word)) ||
    (words.length > 1 && containsWord(text, words.join('')))
  );
}

function surroundingText(
  text: string,
  range: TextRange,
  padding: number,
): string {
  return text.slice(Math.max(0, range.start - padding), range.end + padding);
}

function makeSnippet(text: string, range: TextRange): string {
  const collapsed = surroundingText(text, range, SNIPPET_PADDING)
    .replace(/\s+/g, ' ')
    .trim();
  return collapsed.slice(0, MAX_SNIPPET_LENGTH);
}

/** Judges one occurrence of the number by what is written right next to it. */
function inspectOccurrence(
  page: SourcePage,
  range: TextRange,
  vehicle: VehicleDescription,
  domain: string,
): VerifiedSource {
  const context = surroundingText(page.text, range, CONTEXT_WINDOW);
  return {
    url: page.url,
    domain,
    vehicleMentioned: mentionsVehicle(context, vehicle),
    engineMatched: mentionsEngine(context, vehicle.engine),
    snippet: makeSnippet(page.text, range),
  };
}

function rank(source: VerifiedSource): number {
  return (source.vehicleMentioned ? 2 : 0) + (source.engineMatched ? 1 : 0);
}

function collectSources(
  partNumber: string,
  vehicle: VehicleDescription,
  pages: readonly SourcePage[],
): VerifiedSource[] {
  const byDomain = new Map<string, VerifiedSource>();

  for (const page of pages) {
    const domain = registrableDomain(page.url);
    if (domain === null) continue;

    for (const range of locatePartNumber(page.text, partNumber)) {
      const candidate = inspectOccurrence(page, range, vehicle, domain);
      const existing = byDomain.get(domain);
      if (existing === undefined || rank(candidate) > rank(existing)) {
        byDomain.set(domain, candidate);
      }
    }
  }
  return [...byDomain.values()];
}

function confirmedReason(
  withVehicle: number,
  engineSupport: number,
  hasEngine: boolean,
): string {
  const base = `Номер знайдено поруч з авто на ${withVehicle} незалежних сайтах`;
  if (!hasEngine) return base;
  return engineSupport > 0
    ? `${base}, двигун збігається на ${engineSupport}`
    : `${base}, але двигун не підтверджено`;
}

/**
 * Decides how much a candidate part number can be trusted, using only what the agent
 * actually read. The language model never influences this result.
 */
export function verifyCandidate(
  partNumber: string,
  vehicle: VehicleDescription,
  pages: readonly SourcePage[],
): VerificationResult {
  if (normalizePartNumber(partNumber).length < MIN_PART_NUMBER_LENGTH) {
    return {
      status: 'unverified',
      sources: [],
      engineSupport: 0,
      reason: 'Номер надто короткий для надійної перевірки',
    };
  }

  const sources = collectSources(partNumber, vehicle, pages);
  if (sources.length === 0) {
    return {
      status: 'unverified',
      sources,
      engineSupport: 0,
      reason: 'Номер не знайдено в жодному з прочитаних джерел',
    };
  }

  const withVehicle = sources.filter(
    (source) => source.vehicleMentioned,
  ).length;
  const engineSupport = sources.filter(
    (source) => source.vehicleMentioned && source.engineMatched === true,
  ).length;

  if (withVehicle >= MIN_INDEPENDENT_DOMAINS) {
    return {
      status: 'confirmed',
      sources,
      engineSupport,
      reason: confirmedReason(
        withVehicle,
        engineSupport,
        vehicle.engine !== undefined,
      ),
    };
  }

  const reason =
    withVehicle === 1
      ? 'Номер знайдено поруч з авто лише на одному сайті, перевірте вручну'
      : 'Номер знайдено, але ніде поруч з ним не названо це авто, перевірте вручну';
  return { status: 'single_source', sources, engineSupport, reason };
}
