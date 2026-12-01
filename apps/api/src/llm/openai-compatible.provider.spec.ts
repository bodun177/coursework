import { parseRequestBody } from '../test-support/request-body.js';
import { LlmError } from './llm.types.js';
import { OpenAiCompatibleLlmProvider } from './openai-compatible.provider.js';

const CONFIG = {
  baseUrl: 'https://llm.example.com',
  model: 'test-model',
  apiKey: 'sk-test-key',
} as const;

type FetchFn = typeof fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function completion(message: Record<string, unknown>, finishReason = 'stop') {
  return {
    choices: [{ message, finish_reason: finishReason }],
    usage: { prompt_tokens: 12, completion_tokens: 5 },
  };
}

function createProvider(fetchFn: FetchFn) {
  return new OpenAiCompatibleLlmProvider(CONFIG, fetchFn);
}

describe('OpenAiCompatibleLlmProvider', () => {
  it('sends an authorized chat completion request with model and messages', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse(completion({ role: 'assistant', content: 'Привіт' })),
    );

    await createProvider(fetchFn).chat({
      messages: [{ role: 'user', content: 'Привіт' }],
    });

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://llm.example.com/chat/completions');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer sk-test-key',
    );
    expect(parseRequestBody(init)).toEqual({
      model: 'test-model',
      messages: [{ role: 'user', content: 'Привіт' }],
    });
  });

  it('returns the assistant text, finish reason and token usage', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse(completion({ role: 'assistant', content: 'Відповідь' })),
    );

    const result = await createProvider(fetchFn).chat({
      messages: [{ role: 'user', content: 'Питання' }],
    });

    expect(result).toEqual({
      message: { content: 'Відповідь', toolCalls: [] },
      finishReason: 'stop',
      usage: { promptTokens: 12, completionTokens: 5 },
    });
  });

  it('maps tools and tool-call history to the OpenAI wire format', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse(completion({ role: 'assistant', content: 'Готово' })),
    );

    await createProvider(fetchFn).chat({
      messages: [
        { role: 'user', content: 'Знайди номер' },
        {
          role: 'assistant',
          content: null,
          toolCalls: [
            { id: 'call_1', name: 'web_search', arguments: '{"q":"x"}' },
          ],
        },
        { role: 'tool', toolCallId: 'call_1', content: '[]' },
      ],
      tools: [
        {
          name: 'web_search',
          description: 'Search the web',
          parameters: { type: 'object', properties: {} },
        },
      ],
    });

    const body = parseRequestBody(fetchFn.mock.calls[0][1]) as {
      messages: unknown[];
      tools: unknown;
    };
    expect(body.messages[1]).toEqual({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'web_search', arguments: '{"q":"x"}' },
        },
      ],
    });
    expect(body.messages[2]).toEqual({
      role: 'tool',
      tool_call_id: 'call_1',
      content: '[]',
    });
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: 'Search the web',
          parameters: { type: 'object', properties: {} },
        },
      },
    ]);
  });

  it('parses tool calls returned by the model', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse(
        completion(
          {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call_9',
                type: 'function',
                function: { name: 'web_search', arguments: '{"query":"OC90"}' },
              },
            ],
          },
          'tool_calls',
        ),
      ),
    );

    const result = await createProvider(fetchFn).chat({
      messages: [{ role: 'user', content: 'x' }],
    });

    expect(result.finishReason).toBe('tool_calls');
    expect(result.message.toolCalls).toEqual([
      { id: 'call_9', name: 'web_search', arguments: '{"query":"OC90"}' },
    ]);
  });

  it('throws LlmError with the status on an HTTP error, without leaking the key', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse({ error: { message: 'Authentication Fails' } }, 401),
    );

    const error = await createProvider(fetchFn)
      .chat({ messages: [{ role: 'user', content: 'x' }] })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LlmError);
    expect((error as LlmError).status).toBe(401);
    expect((error as LlmError).message).toContain('Authentication Fails');
    expect((error as LlmError).message).not.toContain('sk-test-key');
  });

  it('throws LlmError when the response has an unexpected shape', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => jsonResponse({ choices: [] }));

    await expect(
      createProvider(fetchFn).chat({
        messages: [{ role: 'user', content: 'x' }],
      }),
    ).rejects.toThrow(LlmError);
  });

  it('wraps network failures in LlmError', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(
      createProvider(fetchFn).chat({
        messages: [{ role: 'user', content: 'x' }],
      }),
    ).rejects.toThrow(LlmError);
  });

  it('strips a trailing slash from the base URL', async () => {
    const fetchFn = vi.fn<FetchFn>(async () =>
      jsonResponse(completion({ role: 'assistant', content: 'ok' })),
    );
    const provider = new OpenAiCompatibleLlmProvider(
      { ...CONFIG, baseUrl: 'https://llm.example.com/v1/' },
      fetchFn,
    );

    await provider.chat({ messages: [{ role: 'user', content: 'x' }] });

    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://llm.example.com/v1/chat/completions',
    );
  });
});
