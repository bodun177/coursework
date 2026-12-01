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

const ATTRIBUTES: SqlRow[] = [
  { passangercarid: 4618, attributetype: 'Power', displayvalue: '66 kW' },
  { passangercarid: 4618, attributetype: 'Power', displayvalue: '90 PS' },
  {
    passangercarid: 4618,
    attributetype: 'Capacity_Technical',
    displayvalue: '1896 ccm',
  },
  { passangercarid: 4618, attributetype: 'FuelType', displayvalue: 'Дизель' },
  { passangercarid: 4618, attributetype: 'EngineCode', displayvalue: '1Z' },
  { passangercarid: 4618, attributetype: 'EngineCode', displayvalue: 'AHU' },
  { passangercarid: 4618, attributetype: 'BodyType', displayvalue: 'седан' },
  {
    passangercarid: 4618,
    attributetype: 'DriveType',
    displayvalue: 'Привод на передние колеса',
  },
];

describe('TecDocSqlSource.listMakes', () => {
  it('returns passenger car makes with numeric ids', async () => {
    const executor = new FakeExecutor([
      [
        'FROM manufacturers',
        [
          { id: '5', description: 'AUDI' },
          { id: 16, description: 'BMW' },
        ],
      ],
    ]);

    const makes = await new TecDocSqlSource(executor).listMakes();

    expect(makes).toEqual([
      { id: 5, name: 'AUDI' },
      { id: 16, name: 'BMW' },
    ]);
    expect(executor.calls[0].sql).toContain('ispassengercar = 1');
  });
});

describe('TecDocSqlSource.listModels', () => {
  it('queries by make id and maps names and years', async () => {
    const executor = new FakeExecutor([
      [
        'FROM models',
        [
          {
            id: 253,
            description: 'A4 (8D2, B5)',
            constructioninterval: '11.1994 - 09.2001',
          },
        ],
      ],
    ]);

    const models = await new TecDocSqlSource(executor).listModels(5);

    expect(models).toEqual([
      { id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' },
    ]);
    expect(executor.calls[0].params).toEqual([5]);
  });
});

describe('TecDocSqlSource.listVehicles', () => {
  it('builds vehicles with registration-document style attributes', async () => {
    const executor = new FakeExecutor([
      [
        'FROM passanger_cars',
        [
          {
            id: 4618,
            fulldescription: 'AUDI A4 (8D2, B5) 1.9 TDI',
            constructioninterval: '01.1995 - 11.2000',
          },
        ],
      ],
      ['FROM passanger_car_attributes', ATTRIBUTES],
    ]);

    const [vehicle] = await new TecDocSqlSource(executor).listVehicles(253);

    expect(vehicle).toEqual({
      id: 4618,
      name: 'AUDI A4 (8D2, B5) 1.9 TDI',
      years: '01.1995 - 11.2000',
      powerKw: 66,
      capacityCcm: 1896,
      fuel: 'Дизель',
      engineCodes: ['1Z', 'AHU'],
      body: 'седан',
      drive: 'Привод на передние колеса',
    });
  });

  it('asks for attributes of all returned vehicles in one query', async () => {
    const executor = new FakeExecutor([
      [
        'FROM passanger_cars',
        [
          { id: 1, fulldescription: 'A', constructioninterval: '' },
          { id: 2, fulldescription: 'B', constructioninterval: '' },
        ],
      ],
    ]);

    await new TecDocSqlSource(executor).listVehicles(253);

    const attributeCalls = executor.calls.filter((call) =>
      call.sql.includes('passanger_car_attributes'),
    );
    expect(attributeCalls).toHaveLength(1);
    expect(attributeCalls[0].params).toContain(1);
    expect(attributeCalls[0].params).toContain(2);
  });

  it('keeps vehicles that have no attributes', async () => {
    const executor = new FakeExecutor([
      [
        'FROM passanger_cars',
        [{ id: 7, fulldescription: 'X', constructioninterval: '01.2000 - ' }],
      ],
    ]);

    const [vehicle] = await new TecDocSqlSource(executor).listVehicles(1);

    expect(vehicle).toEqual({
      id: 7,
      name: 'X',
      years: '01.2000 - ',
      engineCodes: [],
    });
  });

  it('skips the attribute query when the model has no vehicles', async () => {
    const executor = new FakeExecutor([]);

    const vehicles = await new TecDocSqlSource(executor).listVehicles(1);

    expect(vehicles).toEqual([]);
    expect(executor.calls).toHaveLength(1);
  });
});

describe('TecDocSqlSource.findArticlesByOe', () => {
  const ARTICLE_ROWS: SqlRow[] = [
    { supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' },
    { supplierid: 4, supplier: 'MANN-FILTER', article: 'W 940/44' },
    { supplierid: 21, supplier: 'VALEO', article: '586015' },
  ];

  it('normalizes the OE number and removes duplicate articles', async () => {
    const executor = new FakeExecutor([['FROM article_oe', ARTICLE_ROWS]]);

    const articles = await new TecDocSqlSource(executor).findArticlesByOe(
      '028 115 561-e',
    );

    expect(executor.calls[0].params).toEqual(['028115561E']);
    expect(articles).toEqual([
      {
        supplierId: 4,
        supplier: 'MANN-FILTER',
        articleNumber: 'W 940/44',
        fitsVehicle: null,
      },
      {
        supplierId: 21,
        supplier: 'VALEO',
        articleNumber: '586015',
        fitsVehicle: null,
      },
    ]);
  });

  it('marks which articles fit the chosen vehicle', async () => {
    const executor = new FakeExecutor([
      ['FROM article_oe', ARTICLE_ROWS],
      [
        'FROM article_li',
        [{ supplierId: 4, DataSupplierArticleNumber: 'W 940/44' }],
      ],
    ]);

    const articles = await new TecDocSqlSource(executor).findArticlesByOe(
      '028115561E',
      4618,
    );

    expect(
      articles.map((article) => [article.articleNumber, article.fitsVehicle]),
    ).toEqual([
      ['W 940/44', true],
      ['586015', false],
    ]);
    const fitCall = executor.calls.find((call) =>
      call.sql.includes('FROM article_li'),
    );
    expect(fitCall?.params).toContain(4618);
  });

  it('does not query the database for an unusable OE number', async () => {
    const executor = new FakeExecutor([]);

    expect(await new TecDocSqlSource(executor).findArticlesByOe('  ')).toEqual(
      [],
    );
    expect(await new TecDocSqlSource(executor).findArticlesByOe('A1')).toEqual(
      [],
    );
    expect(executor.calls).toHaveLength(0);
  });

  it('skips the fit query when no article was found', async () => {
    const executor = new FakeExecutor([]);

    const articles = await new TecDocSqlSource(executor).findArticlesByOe(
      '028115561E',
      4618,
    );

    expect(articles).toEqual([]);
    expect(executor.calls).toHaveLength(1);
  });
});
