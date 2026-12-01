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

describe('TecDocSqlSource.listVehicleArticles: OE numbers of the vehicle make come first', () => {
  const executor = () =>
    new FakeExecutor([
      [
        'FROM article_links',
        [{ supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' }],
      ],
      [
        'FROM article_oe',
        [
          {
            supplierid: 4,
            datasupplierarticlenumber: 'W 940/44',
            OENbr: '028 115 561 E',
          },
        ],
      ],
    ]);

  it('asks the database to put the make of the chosen vehicle first', async () => {
    const fake = executor();

    await new TecDocSqlSource(fake).listVehicleArticles(4618, 7);

    const oeCall = fake.calls.find((call) =>
      call.sql.includes('FROM article_oe'),
    );
    expect(oeCall?.sql).toContain('ORDER BY');
    expect(oeCall?.sql).toContain('manufacturerId');
    expect(oeCall?.params.at(-1)).toBe(4618);
  });

  it('still returns the OE numbers in the order the database gave them', async () => {
    const fake = new FakeExecutor([
      [
        'FROM article_links',
        [{ supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' }],
      ],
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
            OENbr: '105000603000',
          },
        ],
      ],
    ]);

    const [article] = await new TecDocSqlSource(fake).listVehicleArticles(
      4618,
      7,
    );

    expect(article.oeNumbers).toEqual(['028 115 561 E', '105000603000']);
  });
});
