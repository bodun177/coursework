import type { ArticleMatch, CatalogSource } from '../catalog/catalog.types.js';
import type { CatalogCheck } from './lookup.types.js';

const MAX_LISTED_ARTICLES = 3;

const UNCHECKED: CatalogCheck = { status: 'unchecked' };

function uniqueArticles(articles: readonly ArticleMatch[]): ArticleMatch[] {
  const seen = new Map<string, ArticleMatch>();
  for (const article of articles) {
    const key = `${article.supplierId}|${article.articleNumber}`;
    const existing = seen.get(key);
    if (
      existing === undefined ||
      (article.fitsVehicle === true && existing.fitsVehicle !== true)
    ) {
      seen.set(key, article);
    }
  }
  return [...seen.values()];
}

function listFitting(fitting: readonly ArticleMatch[]): string {
  const shown = fitting
    .slice(0, MAX_LISTED_ARTICLES)
    .map((article) => `${article.supplier} ${article.articleNumber}`)
    .join(', ');
  const more =
    fitting.length > MAX_LISTED_ARTICLES
      ? ` та ще ${fitting.length - MAX_LISTED_ARTICLES}`
      : '';
  return `У каталозі для цього авто: ${shown}${more}`;
}

/**
 * Asks the TecDoc catalog whether a number the agent found really belongs to the chosen
 * vehicle. The number is tried both as an OE number and as an aftermarket article number,
 * because the model does not always label them correctly. Never throws.
 */
export async function checkCandidateInCatalog(
  partNumber: string,
  vehicleId: number | undefined,
  catalog: CatalogSource | undefined,
): Promise<CatalogCheck> {
  if (vehicleId === undefined || catalog === undefined) return UNCHECKED;

  const results = await Promise.allSettled([
    catalog.findArticlesByOe(partNumber, vehicleId),
    catalog.findArticlesByNumber(partNumber, vehicleId),
  ]);

  const articles = uniqueArticles(
    results.flatMap((result) =>
      result.status === 'fulfilled' ? result.value : [],
    ),
  );
  const anyFailed = results.some((result) => result.status === 'rejected');

  // A failed lookup plus an empty answer from the other proves nothing.
  if (articles.length === 0) {
    return anyFailed ? UNCHECKED : { status: 'not_in_catalog' };
  }

  const fitting = articles.filter((article) => article.fitsVehicle === true);
  if (fitting.length > 0)
    return { status: 'fits', detail: listFitting(fitting) };

  return {
    status: 'does_not_fit',
    detail:
      'Номер є в каталозі, але жоден артикул не привʼязаний до цього авто',
  };
}
