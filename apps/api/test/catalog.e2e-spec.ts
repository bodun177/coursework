import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  CATALOG_SOURCE,
  CatalogUnavailableError,
  type CatalogSource,
} from '../src/catalog/catalog.types.js';
import { APP_CONFIG } from '../src/config/config.module.js';
import { configureApp } from '../src/configure-app.js';
import { TEST_CONFIG } from './support/test-config.js';

function fakeCatalog(overrides: Partial<CatalogSource> = {}): CatalogSource {
  return {
    listMakes: async () => [{ id: 5, name: 'AUDI' }],
    listModels: async () => [
      { id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' },
    ],
    listVehicles: async () => [
      {
        id: 4618,
        name: 'AUDI A4 1.9 TDI',
        years: '01.1995 - 11.2000',
        engineCodes: ['1Z'],
      },
    ],
    findArticlesByOe: async () => [
      {
        supplierId: 4,
        supplier: 'MANN-FILTER',
        articleNumber: 'W 940/44',
        fitsVehicle: true,
      },
    ],
    findArticlesByNumber: async () => [],
    listProducts: async () => [],
    listVehicleArticles: async () => [],
    ...overrides,
  };
}

async function createApp(
  catalog: CatalogSource,
): Promise<INestApplication<App>> {
  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(TEST_CONFIG)
    .overrideProvider(CATALOG_SOURCE)
    .useValue(catalog)
    .compile();

  const app = configureApp(
    moduleRef.createNestApplication<INestApplication<App>>(),
  );
  await app.init();
  return app;
}

describe('catalog endpoints (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  it('lists makes', async () => {
    app = await createApp(fakeCatalog());

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/makes',
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ id: 5, name: 'AUDI' }]);
  });

  it('lists models of a make', async () => {
    const listModels = vi.fn(async () => [
      { id: 253, name: 'A4', years: '1994 - 2001' },
    ]);
    app = await createApp(fakeCatalog({ listModels }));

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/models?makeId=5',
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(listModels).toHaveBeenCalledWith(5);
  });

  it('lists vehicles of a model', async () => {
    app = await createApp(fakeCatalog());

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/vehicles?modelId=253',
    );

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({ id: 4618, engineCodes: ['1Z'] });
  });

  it('finds articles by OE number and checks fit for a vehicle', async () => {
    const findArticlesByOe = vi.fn(async () => [
      {
        supplierId: 4,
        supplier: 'MANN-FILTER',
        articleNumber: 'W 940/44',
        fitsVehicle: true,
      },
    ]);
    app = await createApp(fakeCatalog({ findArticlesByOe }));

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/articles?oe=028115561E&vehicleId=4618',
    );

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({
      articleNumber: 'W 940/44',
      fitsVehicle: true,
    });
    expect(findArticlesByOe).toHaveBeenCalledWith('028115561E', 4618);
  });

  it('works without a vehicle id', async () => {
    const findArticlesByOe = vi.fn(async () => []);
    app = await createApp(fakeCatalog({ findArticlesByOe }));

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/articles?oe=028115561E',
    );

    expect(response.status).toBe(200);
    expect(findArticlesByOe).toHaveBeenCalledWith('028115561E', undefined);
  });

  it.each([
    ['/api/catalog/models'],
    ['/api/catalog/models?makeId=abc'],
    ['/api/catalog/models?makeId=-1'],
    ['/api/catalog/vehicles?modelId=0'],
    ['/api/catalog/articles'],
    ['/api/catalog/articles?oe=028115561E&vehicleId=x'],
    [`/api/catalog/articles?oe=${'A'.repeat(100)}`],
  ])('rejects invalid input %s with 400', async (url) => {
    app = await createApp(fakeCatalog());

    const response = await request(app.getHttpServer()).get(url);

    expect(response.status).toBe(400);
  });

  it('answers 503 when the catalog database is not configured', async () => {
    app = await createApp(
      fakeCatalog({
        listMakes: async () => {
          throw new CatalogUnavailableError(
            'Catalog database is not configured',
          );
        },
      }),
    );

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/makes',
    );

    expect(response.status).toBe(503);
  });

  it('answers 502 without leaking details when the database query fails', async () => {
    app = await createApp(
      fakeCatalog({
        listMakes: async () => {
          throw new Error(
            "Access denied for user 'user_x' (using password: YES) secret-pw",
          );
        },
      }),
    );

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/makes',
    );

    expect(response.status).toBe(502);
    expect(JSON.stringify(response.body)).not.toContain('secret-pw');
  });
});
