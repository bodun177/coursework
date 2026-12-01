import type {
  CatalogProduct,
  CatalogSource,
  VehicleArticle,
} from '../catalog/catalog.types.js';
import type {
  ChatRequest,
  ChatResponse,
  LlmProvider,
  ToolCall,
} from '../llm/llm.types.js';
import { LlmError } from '../llm/llm.types.js';
import type { SearchProvider, SearchResult } from '../search/search.types.js';
import { PartsLookupAgent } from './parts-lookup.agent.js';
import type { LookupRequest } from './lookup.types.js';

const CATALOG_OE = '028 115 561 E';
const CATALOG_ARTICLE = '0 451 103 346';
const WEB_ONLY = 'W 940/44';

const REQUEST: LookupRequest = {
  vehicle: { make: 'Audi', model: 'A4', engine: '1.9 TDI' },
  part: 'оливний фільтр',
  vehicleId: 4618,
};

const OIL_FILTER: CatalogProduct = {
  id: 7,
  name: 'Масляный фильтр',
  group: 'Смазывание',
  articleCount: 62,
};

const CATALOG_ARTICLES: VehicleArticle[] = [
  {
    supplierId: 30,
    supplier: 'BOSCH',
    articleNumber: CATALOG_ARTICLE,
    oeNumbers: [CATALOG_OE],
  },
];

function call(id: string, name: string, args: unknown): ToolCall {
  return { id, name, arguments: JSON.stringify(args) };
}

function reply(toolCalls: ToolCall[]): ChatResponse {
  return {
    message: { content: null, toolCalls },
    finishReason: 'tool_calls',
    usage: { promptTokens: 1, completionTokens: 1 },
  };
}

class ScriptedLlm implements LlmProvider {
  private index = 0;
  readonly requests: ChatRequest[] = [];

  constructor(private readonly script: readonly ChatResponse[]) {}

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.requests.push(request);
    const next = this.script[this.index];
    this.index += 1;
    if (next === undefined) throw new Error('script exhausted');
    return next;
  }
}

function page(url: string, text: string): SearchResult {
  return { url, title: 't', content: text, rawContent: text, score: 1 };
}

/** Two independent sites show the web-only number and the catalog's OE number. */
const SEARCH: SearchProvider = {
  search: async () => [
    page(
      'https://a.example.com/x',
      `Audi A4 1.9 TDI ${WEB_ONLY} ${CATALOG_OE}`,
    ),
    page(
      'https://b.example.org/y',
      `Audi A4 1.9 TDI ${WEB_ONLY} ${CATALOG_OE}`,
    ),
  ],
};

function submitScript(candidates: unknown[]): ScriptedLlm {
  return new ScriptedLlm([
    reply([call('s', 'web_search', { query: 'q' })]),
    reply([call('submit', 'submit_candidates', { candidates })]),
  ]);
}

function catalogSource(
  overrides: Partial<Record<keyof CatalogSource, unknown>> = {},
): CatalogSource {
  return {
    listProducts: vi.fn(async () => [OIL_FILTER]),
    listVehicleArticles: vi.fn(async () => CATALOG_ARTICLES),
    findArticlesByOe: vi.fn(async () => []),
    findArticlesByNumber: vi.fn(async () => []),
    ...overrides,
  } as unknown as CatalogSource;
}

function userMessage(llm: ScriptedLlm): string {
  const first = llm.requests[0].messages.find(
    (message) => message.role === 'user',
  );
  return first?.content ?? '';
}

describe('PartsLookupAgent: the catalog first, then the web', () => {
  it('tells the model what the catalog already knows, so it looks for something extra', async () => {
    const llm = submitScript([]);

    await new PartsLookupAgent(llm, SEARCH, {}, catalogSource()).lookup(
      REQUEST,
    );

    const message = userMessage(llm);
    expect(message).toContain(CATALOG_OE);
    expect(message).toContain(CATALOG_ARTICLE);
    expect(message).toMatch(/catalog/i);
  });

  it('returns what the catalog found even if the web adds nothing', async () => {
    const llm = submitScript([]);

    const outcome = await new PartsLookupAgent(
      llm,
      SEARCH,
      {},
      catalogSource(),
    ).lookup(REQUEST);

    expect(outcome.catalog).toEqual({
      status: 'matched',
      products: ['Масляный фильтр'],
    });
    expect(outcome.candidates.map((c) => [c.partNumber, c.origin])).toEqual(
      expect.arrayContaining([
        [CATALOG_OE, 'catalog'],
        [CATALOG_ARTICLE, 'catalog'],
      ]),
    );
    expect(outcome.candidates.every((c) => c.catalog.status === 'fits')).toBe(
      true,
    );
  });

  it('marks a number found by both the catalog and the web, with the web evidence', async () => {
    const llm = submitScript([{ partNumber: CATALOG_OE, kind: 'oem' }]);

    const outcome = await new PartsLookupAgent(
      llm,
      SEARCH,
      {},
      catalogSource(),
    ).lookup(REQUEST);

    const merged = outcome.candidates.filter(
      (c) => c.partNumber === CATALOG_OE,
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].origin).toBe('both');
    expect(merged[0].verification.sources.length).toBeGreaterThan(0);
  });

  it('adds numbers only the web found, marked as web', async () => {
    const llm = submitScript([
      { partNumber: WEB_ONLY, kind: 'analog', brand: 'MANN-FILTER' },
    ]);

    const outcome = await new PartsLookupAgent(
      llm,
      SEARCH,
      {},
      catalogSource(),
    ).lookup(REQUEST);

    const web = outcome.candidates.find((c) => c.partNumber === WEB_ONLY);
    expect(web?.origin).toBe('web');
    expect(web?.verification.status).toBe('confirmed');
  });

  it('keeps the catalog confirmation when the model submits a catalog number it did not read', async () => {
    const quiet: SearchProvider = { search: async () => [] };
    const llm = submitScript([{ partNumber: CATALOG_ARTICLE, kind: 'analog' }]);

    const outcome = await new PartsLookupAgent(
      llm,
      quiet,
      {},
      catalogSource(),
    ).lookup(REQUEST);

    const candidate = outcome.candidates.find(
      (c) => c.partNumber === CATALOG_ARTICLE,
    );
    expect(candidate?.origin).toBe('catalog');
    expect(candidate?.verification.status).toBe('confirmed');
  });

  it('lists catalog-confirmed numbers before web-only ones', async () => {
    const llm = submitScript([{ partNumber: WEB_ONLY, kind: 'analog' }]);

    const outcome = await new PartsLookupAgent(
      llm,
      SEARCH,
      {},
      catalogSource(),
    ).lookup(REQUEST);

    expect(outcome.candidates.at(-1)?.partNumber).toBe(WEB_ONLY);
  });

  it('keeps the catalog results when the AI service fails', async () => {
    const failing: LlmProvider = {
      chat: async () => {
        throw new LlmError('AI down');
      },
    };

    const outcome = await new PartsLookupAgent(
      failing,
      SEARCH,
      {},
      catalogSource(),
    ).lookup(REQUEST);

    expect(outcome.completed).toBe(false);
    expect(outcome.note).toMatch(/інтернет/i);
    expect(outcome.candidates.length).toBeGreaterThan(0);
  });

  it('still fails when the AI service fails and the catalog had nothing', async () => {
    const failing: LlmProvider = {
      chat: async () => {
        throw new LlmError('AI down');
      },
    };
    const empty = catalogSource({ listProducts: vi.fn(async () => []) });

    await expect(
      new PartsLookupAgent(failing, SEARCH, {}, empty).lookup(REQUEST),
    ).rejects.toBeInstanceOf(LlmError);
  });

  it('says so when the catalog has no such part, and searches the web alone', async () => {
    const llm = submitScript([{ partNumber: WEB_ONLY, kind: 'analog' }]);
    const source = catalogSource({ listProducts: vi.fn(async () => []) });

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, source).lookup(
      REQUEST,
    );

    expect(outcome.catalog).toEqual({ status: 'no_match', products: [] });
    expect(userMessage(llm)).not.toContain('already');
    expect(outcome.candidates.map((c) => c.origin)).toEqual(['web']);
  });

  it('reports the catalog as unavailable and still searches the web', async () => {
    const llm = submitScript([{ partNumber: WEB_ONLY, kind: 'analog' }]);
    const source = catalogSource({
      listProducts: vi.fn(async () => {
        throw new Error('db down');
      }),
    });

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, source).lookup(
      REQUEST,
    );

    expect(outcome.catalog?.status).toBe('unavailable');
    expect(outcome.completed).toBe(true);
    expect(outcome.candidates).toHaveLength(1);
  });

  it('does not ask the catalog for a part when no vehicle was chosen', async () => {
    const listProducts = vi.fn(async () => [OIL_FILTER]);
    const source = catalogSource({ listProducts });
    const llm = submitScript([{ partNumber: WEB_ONLY, kind: 'analog' }]);
    const { vehicleId: _omitted, ...withoutVehicleId } = REQUEST;

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, source).lookup(
      withoutVehicleId,
    );

    expect(listProducts).not.toHaveBeenCalled();
    expect(outcome.catalog).toBeUndefined();
    expect(outcome.candidates[0].origin).toBe('web');
  });
});
