import type { SqlExecutor, SqlRow } from './sql-executor.js';
import { TecDocSqlSource } from './tecdoc-sql.source.js';

interface Call {
  readonly sql: string;
  readonly params: readonly unknown[];
}

/** Returns canned rows for the first rule whose text appears in the SQL, and records calls. */
class FakeExecutor implements SqlExecutor {
  readonly calls: Call[] = [];

  constructor(private readonly rules: readonly [string, readonly SqlRow[]][]) {}

  async query(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<readonly SqlRow[]> {
    this.calls.push({ sql, params });
    const rule = this.rules.find(([needle]) => sql.includes(needle));
    return rule ? rule[1] : [];
  }
}

describe('TecDocSqlSource.listProducts', () => {
  it('lists the products of a vehicle grouped by assembly group', async () => {
    const executor = new FakeExecutor([
      [
        'FROM article_links',
        [
          { id: '7', name: 'Масляный фильтр', grp: 'Смазывание', n: '40' },
          {
            id: 281,
            name: 'Тормозные колодки',
            grp: 'Тормозная система',
            n: 25,
          },
        ],
      ],
    ]);

    const products = await new TecDocSqlSource(executor).listProducts(4618);

    expect(products).toEqual([
      { id: 7, name: 'Масляный фильтр', group: 'Смазывание', articleCount: 40 },
      {
        id: 281,
        name: 'Тормозные колодки',
        group: 'Тормозная система',
        articleCount: 25,
      },
    ]);
    expect(executor.calls[0].params).toEqual([4618]);
    expect(executor.calls[0].sql).toContain('linkagetypeid = 2');
  });

  it('returns an empty list when the vehicle has no linked products', async () => {
    const products = await new TecDocSqlSource(
      new FakeExecutor([]),
    ).listProducts(1);

    expect(products).toEqual([]);
  });
});

describe('TecDocSqlSource.listVehicleArticles', () => {
  const ARTICLES: SqlRow[] = [
    { supplierid: 30, supplier: 'BOSCH', article: '0 451 103 346' },
    { supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' },
  ];

  it('returns the articles linked to the vehicle and product, with their OE numbers', async () => {
    const executor = new FakeExecutor([
      ['FROM article_links', ARTICLES],
      [
        'FROM article_oe',
        [
          {
            supplierid: 4,
            datasupplierarticlenumber: 'W 940/44',
            OENbr: '028 115 561 E',
          },
          {
            supplierid: 4,
            datasupplierarticlenumber: 'W 940/44',
            OENbr: '028115561E',
          },
          {
            supplierid: 4,
            datasupplierarticlenumber: 'W 940/44',
            OENbr: '028 115 561 G',
          },
        ],
      ],
    ]);

    const articles = await new TecDocSqlSource(executor).listVehicleArticles(
      4618,
      7,
    );

    expect(executor.calls[0].params).toEqual([4618, 7]);
    expect(articles).toEqual([
      {
        supplierId: 30,
        supplier: 'BOSCH',
        articleNumber: '0 451 103 346',
        oeNumbers: [],
      },
      {
        supplierId: 4,
        supplier: 'MANN-FILTER',
        articleNumber: 'W 940/44',
        oeNumbers: ['028 115 561 E', '028 115 561 G'],
      },
    ]);
  });

  it('shows at most five distinct OE numbers per article', async () => {
    const oeRows = Array.from({ length: 9 }, (_, index) => ({
      supplierid: 4,
      datasupplierarticlenumber: 'W 940/44',
      OENbr: `028 115 56${index}`,
    }));
    const executor = new FakeExecutor([
      ['FROM article_links', [ARTICLES[1]]],
      ['FROM article_oe', oeRows],
    ]);

    const [article] = await new TecDocSqlSource(executor).listVehicleArticles(
      4618,
      7,
    );

    expect(article.oeNumbers).toHaveLength(5);
  });

  it('skips the OE query when there are no articles', async () => {
    const executor = new FakeExecutor([]);

    const articles = await new TecDocSqlSource(executor).listVehicleArticles(
      4618,
      7,
    );

    expect(articles).toEqual([]);
    expect(executor.calls).toHaveLength(1);
  });

  it('removes duplicate articles', async () => {
    const executor = new FakeExecutor([
      ['FROM article_links', [ARTICLES[0], ARTICLES[0]]],
    ]);

    const articles = await new TecDocSqlSource(executor).listVehicleArticles(
      4618,
      7,
    );

    expect(articles).toHaveLength(1);
  });
});
