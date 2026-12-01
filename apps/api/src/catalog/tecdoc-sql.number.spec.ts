import type { SqlExecutor, SqlRow } from './sql-executor.js';
import { TecDocSqlSource } from './tecdoc-sql.source.js';

interface Call {
  readonly sql: string;
  readonly params: readonly unknown[];
}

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

const FOUND: SqlRow[] = [
  { supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' },
  { supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' },
];

describe('TecDocSqlSource.findArticlesByNumber', () => {
  it('looks the article up by its normalized number and removes duplicates', async () => {
    const executor = new FakeExecutor([['FROM articles', FOUND]]);

    const articles = await new TecDocSqlSource(executor).findArticlesByNumber(
      'w 940/44',
    );

    expect(executor.calls[0].sql).toContain('FoundString');
    expect(executor.calls[0].params).toEqual(['W94044']);
    expect(articles).toEqual([
      {
        supplierId: 4,
        supplier: 'MANN-FILTER',
        articleNumber: 'W 940/44',
        fitsVehicle: null,
      },
    ]);
  });

  it('marks whether the article is linked to the chosen vehicle', async () => {
    const executor = new FakeExecutor([
      ['FROM articles', FOUND],
      [
        'FROM article_li',
        [{ supplierId: 4, DataSupplierArticleNumber: 'W 940/44' }],
      ],
    ]);

    const [article] = await new TecDocSqlSource(executor).findArticlesByNumber(
      'W94044',
      4618,
    );

    expect(article.fitsVehicle).toBe(true);
    const fitCall = executor.calls.find((call) =>
      call.sql.includes('FROM article_li'),
    );
    expect(fitCall?.params).toContain(4618);
  });

  it('reports articles that are not linked to the vehicle as not fitting', async () => {
    const executor = new FakeExecutor([['FROM articles', FOUND]]);

    const [article] = await new TecDocSqlSource(executor).findArticlesByNumber(
      'W94044',
      4618,
    );

    expect(article.fitsVehicle).toBe(false);
  });

  it('does not query the database for an unusable number', async () => {
    const executor = new FakeExecutor([]);

    expect(
      await new TecDocSqlSource(executor).findArticlesByNumber(' '),
    ).toEqual([]);
    expect(
      await new TecDocSqlSource(executor).findArticlesByNumber('A1'),
    ).toEqual([]);
    expect(executor.calls).toHaveLength(0);
  });

  it('skips the fit query when nothing was found', async () => {
    const executor = new FakeExecutor([]);

    const articles = await new TecDocSqlSource(executor).findArticlesByNumber(
      'W94044',
      4618,
    );

    expect(articles).toEqual([]);
    expect(executor.calls).toHaveLength(1);
  });
});
