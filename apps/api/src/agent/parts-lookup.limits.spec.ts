import type {
  ChatRequest,
  ChatResponse,
  LlmProvider,
  ToolCall,
} from '../llm/llm.types.js';
import type { SearchProvider, SearchResult } from '../search/search.types.js';
import { PartsLookupAgent } from './parts-lookup.agent.js';
import type { LookupRequest } from './lookup.types.js';

const REQUEST: LookupRequest = {
  vehicle: { make: 'Audi', model: 'A4', engine: '1.9 TDI' },
  part: 'оливний фільтр',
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

function page(url: string, text: string): SearchResult {
  return { url, title: 't', content: text, rawContent: text, score: 1 };
}

const SEARCH: SearchProvider = {
  search: async () => [page('https://a.example.com/x', 'Audi A4 oil filter')],
};

/** Plays a fixed script and records what the model was offered at each step. */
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

  toolNames(step: number): string[] {
    return (this.requests[step].tools ?? []).map((tool) => tool.name);
  }
}

describe('PartsLookupAgent limits', () => {
  it('leaves the model only the submit tool once its searches are used up', async () => {
    const llm = new ScriptedLlm([
      reply([call('s1', 'web_search', { query: 'a' })]),
      reply([call('s2', 'web_search', { query: 'b' })]),
      reply([call('done', 'submit_candidates', { candidates: [] })]),
    ]);

    await new PartsLookupAgent(llm, SEARCH, {
      maxSearches: 2,
      maxSteps: 5,
    }).lookup(REQUEST);

    expect(llm.toolNames(0)).toEqual(['web_search', 'submit_candidates']);
    expect(llm.toolNames(1)).toEqual(['web_search', 'submit_candidates']);
    expect(llm.toolNames(2)).toEqual(['submit_candidates']);
  });

  it('can always finish: the default limits leave a step to submit after the last search', async () => {
    const searchesWheneverAllowed: LlmProvider = {
      chat: async (request) =>
        (request.tools ?? []).some((tool) => tool.name === 'web_search')
          ? reply([call('s', 'web_search', { query: 'q' })])
          : reply([call('done', 'submit_candidates', { candidates: [] })]),
    };

    const outcome = await new PartsLookupAgent(
      searchesWheneverAllowed,
      SEARCH,
    ).lookup(REQUEST);

    expect(outcome.completed).toBe(true);
    expect(outcome.note).toBeUndefined();
  });

  it('tells the model how many searches it has left', async () => {
    const llm = new ScriptedLlm([
      reply([call('s1', 'web_search', { query: 'a' })]),
      reply([call('done', 'submit_candidates', { candidates: [] })]),
    ]);

    await new PartsLookupAgent(llm, SEARCH, {
      maxSearches: 3,
      maxSteps: 6,
    }).lookup(REQUEST);

    const toolMessage = llm.requests[1].messages.find(
      (message) => message.role === 'tool',
    );
    expect(toolMessage?.content).toMatch(/2 searches? left/i);
  });

  it('still stops at the step limit when the model never submits', async () => {
    const neverSubmits: LlmProvider = {
      chat: async () => reply([call('s', 'web_search', { query: 'q' })]),
    };

    const outcome = await new PartsLookupAgent(neverSubmits, SEARCH, {
      maxSearches: 2,
      maxSteps: 3,
    }).lookup(REQUEST);

    expect(outcome.completed).toBe(false);
    expect(outcome.stepsUsed).toBe(3);
  });
});
