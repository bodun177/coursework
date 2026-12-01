import type {
  ChatRequest,
  ChatResponse,
  LlmProvider,
  ToolCall,
} from '../llm/llm.types.js';
import {
  SearchError,
  type SearchProvider,
  type SearchResult,
} from '../search/search.types.js';
import { PartsLookupAgent } from './parts-lookup.agent.js';
import type { LookupRequest } from './lookup.types.js';

const REQUEST: LookupRequest = {
  vehicle: { make: 'Audi', model: 'A4', year: 1996, engine: '1.9 TDI' },
  part: 'оливний фільтр',
};

const NUMBER = '06A115561B';

function toolCall(id: string, name: string, args: unknown): ToolCall {
  return { id, name, arguments: JSON.stringify(args) };
}

function response(
  toolCalls: ToolCall[],
  content: string | null = null,
): ChatResponse {
  return {
    message: { content, toolCalls },
    finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    usage: { promptTokens: 100, completionTokens: 20 },
  };
}

function searchStep(id: string, query: string): ChatResponse {
  return response([toolCall(id, 'web_search', { query })]);
}

function submitStep(candidates: unknown[]): ChatResponse {
  return response([toolCall('submit', 'submit_candidates', { candidates })]);
}

class ScriptedLlm implements LlmProvider {
  readonly requests: ChatRequest[] = [];
  private index = 0;

  constructor(private readonly script: readonly ChatResponse[]) {}

  async chat(request: ChatRequest): Promise<ChatResponse> {
    this.requests.push(request);
    const next = this.script[this.index];
    this.index += 1;
    if (next === undefined) throw new Error('LLM script exhausted');
    return next;
  }
}

class FakeSearch implements SearchProvider {
  readonly queries: string[] = [];

  constructor(
    private readonly handler: (query: string) => readonly SearchResult[],
  ) {}

  async search(query: string): Promise<readonly SearchResult[]> {
    this.queries.push(query);
    return this.handler(query);
  }
}

function result(url: string, text: string): SearchResult {
  return {
    url,
    title: 'Page',
    content: text.slice(0, 80),
    rawContent: text,
    score: 0.9,
  };
}

const TWO_SITES = [
  result('https://www.euspares.co.uk/a', `Audi A4 oil filter ${NUMBER}`),
  result('https://parts.audiusa.com/b', `Genuine Audi A4 filter ${NUMBER}`),
];

describe('PartsLookupAgent', () => {
  it('searches, then returns candidates verified against the pages it read', async () => {
    const llm = new ScriptedLlm([
      searchStep('c1', 'Audi A4 oil filter OEM'),
      submitStep([{ partNumber: NUMBER, kind: 'oem', brand: 'Audi' }]),
    ]);
    const search = new FakeSearch(() => TWO_SITES);

    const outcome = await new PartsLookupAgent(llm, search).lookup(REQUEST);

    expect(search.queries).toEqual(['Audi A4 oil filter OEM']);
    expect(outcome.completed).toBe(true);
    expect(outcome.candidates).toHaveLength(1);
    expect(outcome.candidates[0]).toMatchObject({
      partNumber: NUMBER,
      kind: 'oem',
      brand: 'Audi',
      verification: { status: 'confirmed' },
    });
    expect(outcome.searchesUsed).toBe(1);
    expect(outcome.tokens).toEqual({ prompt: 200, completion: 40 });
  });

  it('marks a number the model invented as unverified', async () => {
    const llm = new ScriptedLlm([
      searchStep('c1', 'Audi A4 oil filter'),
      submitStep([{ partNumber: '028115561', kind: 'oem' }]),
    ]);
    const search = new FakeSearch(() => TWO_SITES);

    const outcome = await new PartsLookupAgent(llm, search).lookup(REQUEST);

    expect(outcome.candidates[0].verification.status).toBe('unverified');
  });

  it('verifies against pages from earlier searches, not only the latest one', async () => {
    const llm = new ScriptedLlm([
      searchStep('c1', 'first query'),
      searchStep('c2', 'second query'),
      submitStep([{ partNumber: NUMBER, kind: 'oem' }]),
    ]);
    const search = new FakeSearch((query) =>
      query === 'first query'
        ? TWO_SITES
        : [result('https://other.example.com/x', 'nothing here')],
    );

    const outcome = await new PartsLookupAgent(llm, search).lookup(REQUEST);

    expect(outcome.candidates[0].verification.status).toBe('confirmed');
    expect(outcome.searchesUsed).toBe(2);
  });

  it('runs several tool calls from one model step and answers each one', async () => {
    const llm = new ScriptedLlm([
      response([
        toolCall('c1', 'web_search', { query: 'english query' }),
        toolCall('c2', 'web_search', { query: 'запит українською' }),
      ]),
      submitStep([]),
    ]);
    const search = new FakeSearch(() => TWO_SITES);

    await new PartsLookupAgent(llm, search).lookup(REQUEST);

    expect(search.queries).toEqual(['english query', 'запит українською']);
    const toolMessages = llm.requests[1].messages.filter(
      (message) => message.role === 'tool',
    );
    expect(toolMessages.map((message) => message.toolCallId)).toEqual([
      'c1',
      'c2',
    ]);
  });

  it('gives search results to the model as tool output', async () => {
    const llm = new ScriptedLlm([searchStep('c1', 'q'), submitStep([])]);
    const search = new FakeSearch(() => TWO_SITES);

    await new PartsLookupAgent(llm, search).lookup(REQUEST);

    const toolMessage = llm.requests[1].messages.find(
      (message) => message.role === 'tool',
    );
    expect(toolMessage?.content).toContain('https://www.euspares.co.uk/a');
    expect(toolMessage?.content).toContain(NUMBER);
  });

  it('reports a search failure to the model instead of crashing', async () => {
    const llm = new ScriptedLlm([searchStep('c1', 'q'), submitStep([])]);
    const search = new FakeSearch(() => {
      throw new SearchError('Tavily plan limit exceeded', 432);
    });

    const outcome = await new PartsLookupAgent(llm, search).lookup(REQUEST);

    const toolMessage = llm.requests[1].messages.find(
      (message) => message.role === 'tool',
    );
    expect(toolMessage?.content).toMatch(/plan limit exceeded/);
    expect(outcome.completed).toBe(true);
  });

  it('answers malformed tool arguments with an error message', async () => {
    const llm = new ScriptedLlm([
      response([{ id: 'c1', name: 'web_search', arguments: '{not json' }]),
      submitStep([]),
    ]);
    const search = new FakeSearch(() => TWO_SITES);

    const outcome = await new PartsLookupAgent(llm, search).lookup(REQUEST);

    expect(search.queries).toEqual([]);
    const toolMessage = llm.requests[1].messages.find(
      (message) => message.role === 'tool',
    );
    expect(toolMessage?.content).toMatch(/invalid/i);
    expect(outcome.completed).toBe(true);
  });

  it('answers an unknown tool with an error message', async () => {
    const llm = new ScriptedLlm([
      response([toolCall('c1', 'delete_everything', {})]),
      submitStep([]),
    ]);

    await new PartsLookupAgent(llm, new FakeSearch(() => [])).lookup(REQUEST);

    const toolMessage = llm.requests[1].messages.find(
      (message) => message.role === 'tool',
    );
    expect(toolMessage?.content).toMatch(/unknown tool/i);
  });

  it('stops running searches after the search limit', async () => {
    const llm = new ScriptedLlm([
      searchStep('c1', 'one'),
      searchStep('c2', 'two'),
      searchStep('c3', 'three'),
      submitStep([]),
    ]);
    const search = new FakeSearch(() => TWO_SITES);

    const outcome = await new PartsLookupAgent(llm, search, {
      maxSearches: 2,
    }).lookup(REQUEST);

    expect(search.queries).toEqual(['one', 'two']);
    expect(outcome.searchesUsed).toBe(2);
    const lastToolMessage = llm.requests[3].messages
      .filter((message) => message.role === 'tool')
      .at(-1);
    expect(lastToolMessage?.content).toMatch(/search limit/i);
  });

  it('gives up after the step limit and says the result is incomplete', async () => {
    const llm = new ScriptedLlm([
      searchStep('c1', 'a'),
      searchStep('c2', 'b'),
      searchStep('c3', 'c'),
    ]);

    const outcome = await new PartsLookupAgent(
      llm,
      new FakeSearch(() => TWO_SITES),
      {
        maxSteps: 2,
      },
    ).lookup(REQUEST);

    expect(outcome.completed).toBe(false);
    expect(outcome.candidates).toEqual([]);
    expect(outcome.note).toMatch(/ліміт/i);
  });

  it('treats a plain-text answer without submitting candidates as incomplete', async () => {
    const llm = new ScriptedLlm([response([], 'The number is 06A115561B')]);

    const outcome = await new PartsLookupAgent(
      llm,
      new FakeSearch(() => []),
    ).lookup(REQUEST);

    expect(outcome.completed).toBe(false);
    expect(outcome.candidates).toEqual([]);
  });

  it('rejects submitted candidates with an invalid shape', async () => {
    const llm = new ScriptedLlm([
      submitStep([{ kind: 'oem' }]),
      submitStep([{ partNumber: NUMBER, kind: 'oem' }]),
    ]);

    const outcome = await new PartsLookupAgent(
      llm,
      new FakeSearch(() => TWO_SITES),
    ).lookup(REQUEST);

    const toolMessage = llm.requests[1].messages.find(
      (message) => message.role === 'tool',
    );
    expect(toolMessage?.content).toMatch(/invalid/i);
    expect(outcome.candidates).toHaveLength(1);
  });

  it('merges duplicate numbers and sorts confirmed candidates first', async () => {
    const llm = new ScriptedLlm([
      searchStep('c1', 'q'),
      submitStep([
        { partNumber: '1234567', kind: 'analog' },
        { partNumber: '06a 115 561 b', kind: 'oem' },
        { partNumber: NUMBER, kind: 'oem' },
      ]),
    ]);

    const outcome = await new PartsLookupAgent(
      llm,
      new FakeSearch(() => TWO_SITES),
    ).lookup(REQUEST);

    expect(
      outcome.candidates.map((candidate) => candidate.verification.status),
    ).toEqual(['confirmed', 'unverified']);
    expect(outcome.candidates).toHaveLength(2);
  });

  it('describes the vehicle and part in the first message, and offers both tools', async () => {
    const llm = new ScriptedLlm([submitStep([])]);

    await new PartsLookupAgent(llm, new FakeSearch(() => [])).lookup(REQUEST);

    const [first] = llm.requests;
    const userMessage = first.messages.find(
      (message) => message.role === 'user',
    );
    expect(userMessage?.content).toContain('Audi');
    expect(userMessage?.content).toContain('A4');
    expect(userMessage?.content).toContain('1.9 TDI');
    expect(userMessage?.content).toContain('оливний фільтр');
    expect(first.tools?.map((tool) => tool.name).sort()).toEqual([
      'submit_candidates',
      'web_search',
    ]);
  });
});
