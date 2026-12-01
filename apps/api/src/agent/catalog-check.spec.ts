import type { ArticleMatch, CatalogSource } from '../catalog/catalog.types.js';
import { checkCandidateInCatalog } from './catalog-check.js';

const FITTING: ArticleMatch = {
  supplierId: 30,
  supplier: 'BOSCH',
  articleNumber: '0 451 103 346',
  fitsVehicle: true,
};
const NOT_FITTING: ArticleMatch = {
  supplierId: 21,
  supplier: 'VALEO',
  articleNumber: '586015',
  fitsVehicle: false,
};

function catalogWith(
  byOe: () => Promise<readonly ArticleMatch[]>,
  byNumber: () => Promise<readonly ArticleMatch[]>,
) {
  const findArticlesByOe = vi.fn(byOe);
  const findArticlesByNumber = vi.fn(byNumber);
  const catalog = {
    findArticlesByOe,
    findArticlesByNumber,
  } as unknown as CatalogSource;
  return { catalog, findArticlesByOe, findArticlesByNumber };
}

const none = async () => [] as ArticleMatch[];

describe('checkCandidateInCatalog', () => {
  it('reports "fits" when an article for the OE number is linked to the vehicle', async () => {
    const { catalog } = catalogWith(async () => [NOT_FITTING, FITTING], none);

    const check = await checkCandidateInCatalog('028115561E', 4618, catalog);

    expect(check.status).toBe('fits');
    expect(check.detail).toContain('BOSCH 0 451 103 346');
    expect(check.detail).not.toContain('VALEO');
  });

  it('reports "fits" when the number itself is a catalog article linked to the vehicle', async () => {
    const { catalog } = catalogWith(none, async () => [FITTING]);

    const check = await checkCandidateInCatalog('0451103346', 4618, catalog);

    expect(check.status).toBe('fits');
  });

  it('reports "does_not_fit" when the number is known but nothing is linked to the vehicle', async () => {
    const { catalog } = catalogWith(async () => [NOT_FITTING], none);

    const check = await checkCandidateInCatalog('028115561E', 4618, catalog);

    expect(check.status).toBe('does_not_fit');
  });

  it('reports "not_in_catalog" when the catalog does not know the number', async () => {
    const { catalog } = catalogWith(none, none);

    const check = await checkCandidateInCatalog('999999999', 4618, catalog);

    expect(check.status).toBe('not_in_catalog');
  });

  it('passes the vehicle to both lookups', async () => {
    const { catalog, findArticlesByOe, findArticlesByNumber } = catalogWith(
      none,
      none,
    );

    await checkCandidateInCatalog('028115561E', 4618, catalog);

    expect(findArticlesByOe).toHaveBeenCalledWith('028115561E', 4618);
    expect(findArticlesByNumber).toHaveBeenCalledWith('028115561E', 4618);
  });

  it('still uses the other lookup when one of them fails', async () => {
    const { catalog } = catalogWith(
      async () => {
        throw new Error('db down');
      },
      async () => [FITTING],
    );

    expect(
      (await checkCandidateInCatalog('0451103346', 4618, catalog)).status,
    ).toBe('fits');
  });

  it('reports "unchecked" when both lookups fail', async () => {
    const failing = async () => {
      throw new Error('db down');
    };
    const { catalog } = catalogWith(failing, failing);

    const check = await checkCandidateInCatalog('028115561E', 4618, catalog);

    expect(check.status).toBe('unchecked');
  });

  it('reports "unchecked" without touching the catalog when no vehicle was chosen', async () => {
    const { catalog, findArticlesByOe, findArticlesByNumber } = catalogWith(
      none,
      none,
    );

    expect(
      (await checkCandidateInCatalog('028115561E', undefined, catalog)).status,
    ).toBe('unchecked');
    expect(
      (await checkCandidateInCatalog('028115561E', 4618, undefined)).status,
    ).toBe('unchecked');
    expect(findArticlesByOe).not.toHaveBeenCalled();
    expect(findArticlesByNumber).not.toHaveBeenCalled();
  });

  it('lists at most three fitting articles in the detail', async () => {
    const many = ['A', 'B', 'C', 'D', 'E'].map((letter, index) => ({
      ...FITTING,
      supplierId: index,
      supplier: `SUP${letter}`,
      articleNumber: `NUM${letter}`,
    }));
    const { catalog } = catalogWith(async () => many, none);

    const check = await checkCandidateInCatalog('028115561E', 4618, catalog);

    expect(check.detail?.match(/SUP/g)).toHaveLength(3);
  });
});
