import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  CATALOG_SOURCE,
  type CatalogSource,
} from '../src/catalog/catalog.types.js';
import { APP_CONFIG } from '../src/config/config.module.js';
import { configureApp } from '../src/configure-app.js';
import { TEST_CONFIG } from './support/test-config.js';

function fakeCatalog(overrides: Partial<CatalogSource> = {}): CatalogSource {
  return {
    listMakes: async () => [],
    listModels: async () => [],
    listVehicles: async () => [],
    findArticlesByOe: async () => [],
    findArticlesByNumber: async () => [],
    listProducts: async () => [
      { id: 7, name: 'Масляный фильтр', group: 'Смазывание', articleCount: 40 },
    ],
    listVehicleArticles: async () => [
      {
        supplierId: 30,
        supplier: 'BOSCH',
        articleNumber: '0 451 103 346',
        oeNumbers: ['028 115 561 E'],
      },
    ],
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

describe('catalog product endpoints (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  it('lists the products of a vehicle', async () => {
    const listProducts = vi.fn(async () => [
      { id: 7, name: 'Масляный фильтр', group: 'Смазывание', articleCount: 40 },
    ]);
    app = await createApp(fakeCatalog({ listProducts }));

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/products?vehicleId=4618',
    );

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({ id: 7, group: 'Смазывание' });
    expect(listProducts).toHaveBeenCalledWith(4618);
  });

  it('lists the parts of a product that fit the vehicle', async () => {
    const listVehicleArticles = vi.fn(async () => [
      {
        supplierId: 30,
        supplier: 'BOSCH',
        articleNumber: '0 451 103 346',
        oeNumbers: [],
      },
    ]);
    app = await createApp(fakeCatalog({ listVehicleArticles }));

    const response = await request(app.getHttpServer()).get(
      '/api/catalog/parts?vehicleId=4618&productId=7',
    );

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({ supplier: 'BOSCH' });
    expect(listVehicleArticles).toHaveBeenCalledWith(4618, 7);
  });

  it.each([
    ['/api/catalog/products'],
    ['/api/catalog/products?vehicleId=abc'],
    ['/api/catalog/parts?vehicleId=4618'],
    ['/api/catalog/parts?productId=7'],
    ['/api/catalog/parts?vehicleId=0&productId=7'],
  ])('rejects invalid input %s with 400', async (url) => {
    app = await createApp(fakeCatalog());

    const response = await request(app.getHttpServer()).get(url);

    expect(response.status).toBe(400);
  });
});
