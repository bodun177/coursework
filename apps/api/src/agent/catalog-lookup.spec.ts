import type {
  CatalogProduct,
  CatalogSource,
  VehicleArticle,
} from '../catalog/catalog.types.js';
import { lookupInCatalog } from './catalog-lookup.js';

const VEHICLE_ID = 4618;

const OIL_FILTER: CatalogProduct = {
  id: 7,
  name: 'Масляный фильтр',
  group: 'Смазывание',
  articleCount: 62,
};
const AIR_FILTER: CatalogProduct = {
  id: 260,
  name: 'Воздушный фильтр',
  group: 'Фильтр',
  articleCount: 80,
};

function article(
  supplier: string,
  articleNumber: string,
  oeNumbers: string[] = [],
  supplierId = supplier.length,
): VehicleArticle {
  return { supplierId, supplier, articleNumber, oeNumbers };
}

function catalogWith(
  products: readonly CatalogProduct[],
  articlesByProduct: Record<number, readonly VehicleArticle[]>,
) {
  const listVehicleArticles = vi.fn(
    async (_vehicleId: number, productId: number) =>
      articlesByProduct[productId] ?? [],
  );
  const source = {
    listProducts: vi.fn(async () => products),
    listVehicleArticles,
  } as unknown as CatalogSource;
  return { source, listVehicleArticles };
}

describe('lookupInCatalog', () => {
  it('finds the kind of part from a Ukrainian description and lists its articles', async () => {
    const { source } = catalogWith([OIL_FILTER, AIR_FILTER], {
      7: [article('BOSCH', '0 451 103 346', ['028 115 561 E'])],
    });

    const result = await lookupInCatalog(source, VEHICLE_ID, 'оливний фільтр');

    expect(result.status).toBe('matched');
    expect(result.products).toEqual(['Масляный фильтр']);
    const analog = result.candidates.find((c) => c.kind === 'analog');
    expect(analog).toMatchObject({
      partNumber: '0 451 103 346',
      brand: 'BOSCH',
      origin: 'catalog',
      catalog: { status: 'fits' },
      verification: { status: 'confirmed' },
    });
  });

  it('lists the OE numbers the articles replace as original numbers', async () => {
    const { source } = catalogWith([OIL_FILTER], {
      7: [article('BOSCH', '0 451 103 346', ['028 115 561 E'])],
    });

    const result = await lookupInCatalog(source, VEHICLE_ID, 'масляный фильтр');

    expect(result.candidates.find((c) => c.kind === 'oem')).toMatchObject({
      partNumber: '028 115 561 E',
      origin: 'catalog',
      catalog: { status: 'fits' },
    });
  });

  it('does not fetch articles of kinds of part that do not match', async () => {
    const { source, listVehicleArticles } = catalogWith(
      [OIL_FILTER, AIR_FILTER],
      {
        7: [article('BOSCH', '0 451 103 346')],
        260: [article('MANN', 'C 1234')],
      },
    );

    await lookupInCatalog(source, VEHICLE_ID, 'оливний фільтр');

    expect(listVehicleArticles).toHaveBeenCalledTimes(1);
    expect(listVehicleArticles).toHaveBeenCalledWith(VEHICLE_ID, 7);
  });

  it('says so when the catalog has no such kind of part', async () => {
    const { source, listVehicleArticles } = catalogWith([OIL_FILTER], {});

    const result = await lookupInCatalog(
      source,
      VEHICLE_ID,
      'розподільний вал',
    );

    expect(result).toEqual({
      status: 'no_match',
      products: [],
      candidates: [],
    });
    expect(listVehicleArticles).not.toHaveBeenCalled();
  });

  it('does not match everything for a blank description', async () => {
    const { source } = catalogWith([OIL_FILTER], {});

    const result = await lookupInCatalog(source, VEHICLE_ID, '   ');

    expect(result.status).toBe('no_match');
  });

  it('puts the OE numbers that most articles refer to first', async () => {
    const { source } = catalogWith([OIL_FILTER], {
      7: [
        article('BOSCH', 'A1', ['111 111', '222 222']),
        article('MANN', 'A2', ['222 222']),
        article('MAHLE', 'A3', ['222 222', '333 333']),
      ],
    });

    const result = await lookupInCatalog(source, VEHICLE_ID, 'масляный фильтр');

    const oem = result.candidates.filter((c) => c.kind === 'oem');
    expect(oem[0].partNumber).toBe('222 222');
    expect(oem[0].catalog.detail).toMatch(/3/);
  });

  it('counts the same OE number once however it is spaced or cased', async () => {
    const { source } = catalogWith([OIL_FILTER], {
      7: [
        article('BOSCH', 'A1', ['028 115 561 E']),
        article('MANN', 'A2', ['028115561e']),
      ],
    });

    const result = await lookupInCatalog(source, VEHICLE_ID, 'масляный фильтр');

    expect(result.candidates.filter((c) => c.kind === 'oem')).toHaveLength(1);
  });

  it('keeps every brand in view instead of letting one brand fill the list', async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      article('BOSCH', `B ${String(index).padStart(3, '0')}`, [], 1),
    );
    const { source } = catalogWith([OIL_FILTER], {
      7: [...many, article('MANN-FILTER', 'W 940/44', [], 2)],
    });

    const result = await lookupInCatalog(source, VEHICLE_ID, 'масляный фильтр');

    const analogs = result.candidates.filter((c) => c.kind === 'analog');
    expect(analogs.length).toBeLessThanOrEqual(15);
    expect(analogs.map((c) => c.brand)).toContain('MANN-FILTER');
  });

  it('lists a number once even if two kinds of part share it', async () => {
    const { source } = catalogWith(
      [OIL_FILTER, { ...OIL_FILTER, id: 8, name: 'Масляный фильтр, АКПП' }],
      {
        7: [article('BOSCH', '0 451 103 346')],
        8: [article('BOSCH', '0 451 103 346')],
      },
    );

    const result = await lookupInCatalog(source, VEHICLE_ID, 'масляный фильтр');

    expect(result.candidates.map((c) => c.partNumber)).toEqual([
      '0 451 103 346',
    ]);
  });

  it('reports the catalog as unavailable instead of failing', async () => {
    const source = {
      listProducts: async () => {
        throw new Error('db down');
      },
    } as unknown as CatalogSource;

    const result = await lookupInCatalog(source, VEHICLE_ID, 'масляный фильтр');

    expect(result).toEqual({
      status: 'unavailable',
      products: [],
      candidates: [],
    });
  });
});
