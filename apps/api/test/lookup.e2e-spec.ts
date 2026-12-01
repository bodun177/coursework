import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { APP_CONFIG } from '../src/config/config.module.js';
import {
  CATALOG_SOURCE,
  type CatalogSource,
} from '../src/catalog/catalog.types.js';
import { configureApp } from '../src/configure-app.js';
import {
  type ChatResponse,
  type LlmProvider,
  LLM_PROVIDER,
  LlmError,
} from '../src/llm/llm.types.js';
import {
  type SearchProvider,
  type SearchResult,
  SEARCH_PROVIDER,
} from '../src/search/search.types.js';
import { TEST_CONFIG } from './support/test-config.js';

const NUMBER = '06A115561B';

const VALID_BODY = {
  vehicle: { make: 'Audi', model: 'A4', year: 1996, engine: '1.9 TDI' },
  part: 'оливний фільтр',
};

function reply(toolName: string, args: unknown): ChatResponse {
  return {
    message: {
      content: null,
      toolCalls: [
        { id: 'c1', name: toolName, arguments: JSON.stringify(args) },
      ],
    },
    finishReason: 'tool_calls',
    usage: { promptTokens: 10, completionTokens: 5 },
  };
}

function page(url: string): SearchResult {
  return {
    url,
    title: 'Page',
    content: `Audi A4 oil filter ${NUMBER}`,
    rawContent: `Audi A4 oil filter ${NUMBER}`,
    score: 0.9,
  };
}

async function createApp(
  llm: LlmProvider,
  search: SearchProvider,
  catalog?: CatalogSource,
): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(TEST_CONFIG)
    .overrideProvider(LLM_PROVIDER)
    .useValue(llm)
    .overrideProvider(SEARCH_PROVIDER)
    .useValue(search);
  const moduleRef: TestingModule = await (
    catalog
      ? builder.overrideProvider(CATALOG_SOURCE).useValue(catalog)
      : builder
  ).compile();

  const app = configureApp(
    moduleRef.createNestApplication<INestApplication<App>>(),
  );
  await app.init();
  return app;
}

describe('POST /api/lookup (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  it('returns verified candidates for a valid request', async () => {
    const replies = [
      reply('web_search', { query: 'Audi A4 oil filter' }),
      reply('submit_candidates', {
        candidates: [{ partNumber: NUMBER, kind: 'oem' }],
      }),
    ];
    const llm: LlmProvider = {
      chat: async () => replies.shift() as ChatResponse,
    };
    const search: SearchProvider = {
      search: async () => [
        page('https://a.example.com/x'),
        page('https://b.example.org/y'),
      ],
    };
    app = await createApp(llm, search);

    const response = await request(app.getHttpServer())
      .post('/api/lookup')
      .send(VALID_BODY);

    expect(response.status).toBe(201);
    expect(response.body.completed).toBe(true);
    expect(response.body.candidates).toHaveLength(1);
    expect(response.body.candidates[0]).toMatchObject({
      partNumber: NUMBER,
      kind: 'oem',
      verification: { status: 'confirmed' },
    });
  });

  it.each([
    ['missing vehicle make', { ...VALID_BODY, vehicle: { model: 'A4' } }],
    ['missing part', { vehicle: VALID_BODY.vehicle }],
    ['empty part', { ...VALID_BODY, part: '   ' }],
    [
      'absurd year',
      { ...VALID_BODY, vehicle: { ...VALID_BODY.vehicle, year: 3000 } },
    ],
    ['oversized text', { ...VALID_BODY, part: 'x'.repeat(500) }],
  ])('rejects %s with 400', async (_name, body) => {
    const chat = vi.fn();
    app = await createApp({ chat }, { search: vi.fn() });

    const response = await request(app.getHttpServer())
      .post('/api/lookup')
      .send(body);

    expect(response.status).toBe(400);
    expect(chat).not.toHaveBeenCalled();
  });

  it('answers 502 without leaking provider details when the AI service fails', async () => {
    const llm: LlmProvider = {
      chat: async () => {
        throw new LlmError(
          'LLM request failed with status 401: key sk-secret rejected',
          401,
        );
      },
    };
    app = await createApp(llm, { search: vi.fn() });

    const response = await request(app.getHttpServer())
      .post('/api/lookup')
      .send(VALID_BODY);

    expect(response.status).toBe(502);
    expect(JSON.stringify(response.body)).not.toContain('sk-secret');
  });
});

const OIL_FILTER_CATALOG = {
  listProducts: async () => [
    {
      id: 7,
      name: 'Масляный фильтр',
      group: 'Смазывание',
      articleCount: 62,
    },
  ],
  listVehicleArticles: async () => [
    {
      supplierId: 30,
      supplier: 'BOSCH',
      articleNumber: '0 451 103 346',
      oeNumbers: ['028 115 561 E'],
    },
  ],
  findArticlesByOe: async () => [],
  findArticlesByNumber: async () => [],
} as unknown as CatalogSource;

describe('the catalog step of the AI lookup (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  it('POST /api/lookup/catalog answers from the database without asking the AI', async () => {
    const chat = vi.fn();
    const search = vi.fn();
    app = await createApp({ chat }, { search }, OIL_FILTER_CATALOG);

    const response = await request(app.getHttpServer())
      .post('/api/lookup/catalog')
      .send({ vehicleId: 4618, part: 'оливний фільтр' });

    expect(response.status).toBe(201);
    expect(response.body.catalog).toEqual({
      status: 'matched',
      products: ['Масляный фильтр'],
    });
    expect(
      response.body.candidates.map((c: { partNumber: string }) => c.partNumber),
    ).toEqual(expect.arrayContaining(['028 115 561 E', '0 451 103 346']));
    expect(chat).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });

  it('POST /api/lookup/catalog says the catalog is unavailable when it is not configured', async () => {
    app = await createApp({ chat: vi.fn() }, { search: vi.fn() });

    const response = await request(app.getHttpServer())
      .post('/api/lookup/catalog')
      .send({ vehicleId: 4618, part: 'оливний фільтр' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      catalog: { status: 'unavailable', products: [] },
      candidates: [],
    });
  });

  it.each([
    ['missing vehicle', { part: 'оливний фільтр' }],
    ['missing part', { vehicleId: 4618 }],
    ['fractional vehicle id', { vehicleId: 1.5, part: 'оливний фільтр' }],
    ['oversized part', { vehicleId: 4618, part: 'x'.repeat(500) }],
  ])('POST /api/lookup/catalog rejects %s with 400', async (_name, body) => {
    app = await createApp(
      { chat: vi.fn() },
      { search: vi.fn() },
      OIL_FILTER_CATALOG,
    );

    const response = await request(app.getHttpServer())
      .post('/api/lookup/catalog')
      .send(body);

    expect(response.status).toBe(400);
  });

  it('POST /api/lookup adds the web results to what the catalog found', async () => {
    const replies = [
      reply('web_search', { query: 'q' }),
      reply('submit_candidates', {
        candidates: [{ partNumber: NUMBER, kind: 'oem' }],
      }),
    ];
    const llm: LlmProvider = {
      chat: async () => replies.shift() as ChatResponse,
    };
    const search: SearchProvider = {
      search: async () => [
        page('https://a.example.com/x'),
        page('https://b.example.org/y'),
      ],
    };
    app = await createApp(llm, search, OIL_FILTER_CATALOG);

    const response = await request(app.getHttpServer())
      .post('/api/lookup')
      .send({ ...VALID_BODY, vehicleId: 4618 });

    expect(response.status).toBe(201);
    expect(response.body.catalog.status).toBe('matched');
    const origins = Object.fromEntries(
      response.body.candidates.map(
        (c: { partNumber: string; origin: string }) => [c.partNumber, c.origin],
      ),
    );
    expect(origins).toMatchObject({
      '0 451 103 346': 'catalog',
      '028 115 561 E': 'catalog',
      [NUMBER]: 'web',
    });
  });
});
