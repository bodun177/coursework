import type {
  CatalogProduct,
  CatalogSource,
  VehicleArticle,
} from '../catalog/catalog.types.js';
import { normalizePartNumber } from '../verification/part-number.js';
import type { CatalogLookupStatus, LookupCandidate } from './lookup.types.js';
import { matchesStems, toSearchStems } from './part-text.js';

/** How many kinds of part ("Масляный фильтр", "Масляный фильтр, АКПП") are read at most. */
const MAX_PRODUCTS = 3;
const MAX_ANALOGS = 15;
const MAX_ORIGINALS = 8;

export interface CatalogLookupResult {
  readonly status: CatalogLookupStatus;
  /** The catalog's own names of the kinds of part that were used. */
  readonly products: readonly string[];
  readonly candidates: readonly LookupCandidate[];
}

const NO_MATCH: CatalogLookupResult = {
  status: 'no_match',
  products: [],
  candidates: [],
};
const UNAVAILABLE: CatalogLookupResult = {
  status: 'unavailable',
  products: [],
  candidates: [],
};

/** The catalog itself links these numbers to the vehicle, so no web page is needed. */
const CATALOG_VERIFICATION: LookupCandidate['verification'] = {
  status: 'confirmed',
  sources: [],
  engineSupport: 0,
  reason: 'Привʼязано до цього авто в каталозі TecDoc',
};

function matchProducts(
  products: readonly CatalogProduct[],
  part: string,
): CatalogProduct[] {
  const stems = toSearchStems(part);
  if (stems.length === 0) return [];
  return products
    .filter((product) => matchesStems(product.name, stems))
    .sort((left, right) => right.articleCount - left.articleCount)
    .slice(0, MAX_PRODUCTS);
}

/** One article per brand first, then a second per brand, so one brand cannot fill the list. */
function spreadAcrossBrands(
  articles: readonly VehicleArticle[],
): VehicleArticle[] {
  const bySupplier = new Map<number, VehicleArticle[]>();
  for (const article of articles) {
    const list = bySupplier.get(article.supplierId) ?? [];
    list.push(article);
    bySupplier.set(article.supplierId, list);
  }

  const lists = [...bySupplier.values()];
  const spread: VehicleArticle[] = [];
  for (let round = 0; spread.length < articles.length; round += 1) {
    for (const list of lists) {
      const next = list[round];
      if (next !== undefined) spread.push(next);
    }
  }
  return spread;
}

function analogCandidate(article: VehicleArticle): LookupCandidate {
  return {
    partNumber: article.articleNumber,
    kind: 'analog',
    brand: article.supplier,
    origin: 'catalog',
    verification: CATALOG_VERIFICATION,
    catalog: {
      status: 'fits',
      detail: `У каталозі для цього авто: ${article.supplier} ${article.articleNumber}`,
    },
  };
}

function originalCandidate(
  partNumber: string,
  mentions: number,
): LookupCandidate {
  return {
    partNumber,
    kind: 'oem',
    origin: 'catalog',
    verification: CATALOG_VERIFICATION,
    catalog: {
      status: 'fits',
      detail: `Оригінальний номер із каталогу: на нього посилаються артикули для цього авто (${mentions})`,
    },
  };
}

/** The OE numbers that most articles refer to, most-mentioned first. */
function topOriginals(articles: readonly VehicleArticle[]): LookupCandidate[] {
  const counts = new Map<string, { partNumber: string; mentions: number }>();
  for (const article of articles) {
    for (const oe of new Set(article.oeNumbers)) {
      const key = normalizePartNumber(oe);
      const known = counts.get(key);
      if (known) known.mentions += 1;
      else counts.set(key, { partNumber: oe, mentions: 1 });
    }
  }
  return [...counts.values()]
    .sort(
      (left, right) =>
        right.mentions - left.mentions ||
        left.partNumber.localeCompare(right.partNumber),
    )
    .slice(0, MAX_ORIGINALS)
    .map(({ partNumber, mentions }) => originalCandidate(partNumber, mentions));
}

function buildCandidates(
  articles: readonly VehicleArticle[],
): LookupCandidate[] {
  const analogs = spreadAcrossBrands(articles)
    .slice(0, MAX_ANALOGS)
    .map(analogCandidate);
  return dedupe([...topOriginals(articles), ...analogs]);
}

/** A number is listed once, whichever way it is spaced or cased. */
function dedupe(candidates: readonly LookupCandidate[]): LookupCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = normalizePartNumber(candidate.partNumber);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Looks in the TecDoc database first: what the seller typed is matched to the catalog's own
 * kinds of part for this exact vehicle, and the articles linked to it become candidates.
 * Never throws: when the catalog cannot be asked the web search simply carries on alone.
 */
export async function lookupInCatalog(
  catalog: CatalogSource,
  vehicleId: number,
  part: string,
): Promise<CatalogLookupResult> {
  try {
    const matched = matchProducts(await catalog.listProducts(vehicleId), part);
    if (matched.length === 0) return NO_MATCH;

    const lists = await Promise.all(
      matched.map((product) =>
        catalog.listVehicleArticles(vehicleId, product.id),
      ),
    );
    return {
      status: 'matched',
      products: matched.map((product) => product.name),
      candidates: buildCandidates(lists.flat()),
    };
  } catch {
    return UNAVAILABLE;
  }
}
