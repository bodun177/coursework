import type { ArticleMatch, CatalogSource } from '../catalog/catalog.types.js';
import type {
  ChatRequest,
  ChatResponse,
  LlmProvider,
  ToolCall,
} from '../llm/llm.types.js';
import type { SearchProvider, SearchResult } from '../search/search.types.js';
import { PartsLookupAgent } from './parts-lookup.agent.js';
import type { LookupRequest } from './lookup.types.js';

const GOOD = '028115561E';
const WEB_ONLY = '0451103346';

const REQUEST: LookupRequest = {
  vehicle: { make: 'Audi', model: 'A4', engine: '1.9 TDI' },
  part: 'оливний фільтр',
  vehicleId: 4618,
};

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

/** Both numbers are confirmed on two sites, so only the catalog check tells them apart. */
const SEARCH: SearchProvider = {
  search: async () => [
    page('https://a.example.com/x', `Audi A4 1.9 TDI ${GOOD} and ${WEB_ONLY}`),
    page('https://b.example.org/y', `Audi A4 1.9 TDI ${GOOD} and ${WEB_ONLY}`),
  ],
};

function llmFor(candidates: unknown[]): ScriptedLlm {
  return new ScriptedLlm([
    reply([call('s', 'web_search', { query: 'q' })]),
    reply([call('submit', 'submit_candidates', { candidates })]),
  ]);
}

function article(fits: boolean): ArticleMatch {
  return {
    supplierId: 30,
    supplier: 'BOSCH',
    articleNumber: '0 451 103 346',
    fitsVehicle: fits,
  };
}

function catalog(byOe: Record<string, ArticleMatch[]>): CatalogSource {
  return {
    findArticlesByOe: vi.fn(async (oe: string) => byOe[oe] ?? []),
    findArticlesByNumber: vi.fn(async () => []),
  } as unknown as CatalogSource;
}

describe('PartsLookupAgent with a catalog', () => {
  it('checks every candidate against the catalog for the chosen vehicle', async () => {
    const source = catalog({
      [GOOD]: [article(true)],
      [WEB_ONLY]: [article(false)],
    });
    const llm = llmFor([
      { partNumber: GOOD, kind: 'oem' },
      { partNumber: WEB_ONLY, kind: 'oem' },
    ]);

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, source).lookup(
      REQUEST,
    );

    const byNumber = Object.fromEntries(
      outcome.candidates.map((candidate) => [
        candidate.partNumber,
        candidate.catalog.status,
      ]),
    );
    expect(byNumber).toEqual({ [GOOD]: 'fits', [WEB_ONLY]: 'does_not_fit' });
  });

  it('puts candidates that fit the vehicle in the catalog first', async () => {
    const source = catalog({
      [GOOD]: [article(true)],
      [WEB_ONLY]: [article(false)],
    });
    const llm = llmFor([
      { partNumber: WEB_ONLY, kind: 'oem' },
      { partNumber: GOOD, kind: 'oem' },
    ]);

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, source).lookup(
      REQUEST,
    );

    expect(outcome.candidates.map((candidate) => candidate.partNumber)).toEqual(
      [GOOD, WEB_ONLY],
    );
  });

  it('leaves candidates unchecked and does not query the catalog when no vehicle was chosen', async () => {
    const findArticlesByOe = vi.fn(async () => [article(true)]);
    const source = {
      findArticlesByOe,
      findArticlesByNumber: vi.fn(),
    } as unknown as CatalogSource;
    const llm = llmFor([{ partNumber: GOOD, kind: 'oem' }]);
    const { vehicleId: _omitted, ...withoutVehicleId } = REQUEST;

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, source).lookup(
      withoutVehicleId,
    );

    expect(outcome.candidates[0].catalog.status).toBe('unchecked');
    expect(findArticlesByOe).not.toHaveBeenCalled();
  });

  it('leaves candidates unchecked when the agent has no catalog', async () => {
    const llm = llmFor([{ partNumber: GOOD, kind: 'oem' }]);

    const outcome = await new PartsLookupAgent(llm, SEARCH).lookup(REQUEST);

    expect(outcome.candidates[0].catalog.status).toBe('unchecked');
  });

  it('still completes when the catalog is down', async () => {
    const broken = {
      findArticlesByOe: async () => {
        throw new Error('db down');
      },
      findArticlesByNumber: async () => {
        throw new Error('db down');
      },
    } as unknown as CatalogSource;
    const llm = llmFor([{ partNumber: GOOD, kind: 'oem' }]);

    const outcome = await new PartsLookupAgent(llm, SEARCH, {}, broken).lookup(
      REQUEST,
    );

    expect(outcome.completed).toBe(true);
    expect(outcome.candidates[0].catalog.status).toBe('unchecked');
  });
});
