import { z } from 'zod';
import type { LlmConfig } from '../config/app-config.js';
import {
  type ChatMessage,
  type ChatRequest,
  type ChatResponse,
  type LlmProvider,
  LlmError,
  type ToolDefinition,
} from './llm.types.js';

const REQUEST_TIMEOUT_MS = 60_000;
const MAX_ERROR_DETAIL_LENGTH = 300;

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
          tool_calls: z
            .array(
              z.object({
                id: z.string(),
                function: z.object({ name: z.string(), arguments: z.string() }),
              }),
            )
            .optional(),
        }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
  usage: z
    .object({ prompt_tokens: z.number(), completion_tokens: z.number() })
    .optional(),
});

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) });

function toWireMessage(message: ChatMessage): Record<string, unknown> {
  switch (message.role) {
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content,
        ...(message.toolCalls?.length
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: call.arguments },
              })),
            }
          : {}),
      };
    case 'tool':
      return {
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      };
    default:
      return { role: message.role, content: message.content };
  }
}

function toWireTool(tool: ToolDefinition): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

async function readErrorDetail(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const parsed = errorBodySchema.safeParse(JSON.parse(text));
    if (parsed.success) return parsed.data.error.message;
  } catch {
    // Not JSON: fall back to the raw text below.
  }
  return text.slice(0, MAX_ERROR_DETAIL_LENGTH);
}

/** Works with any OpenAI-compatible chat completions API (DeepSeek, Qwen, etc.). */
export class OpenAiCompatibleLlmProvider implements LlmProvider {
  private readonly endpoint: string;

  constructor(
    private readonly config: LlmConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }

  async chat(
    request: ChatRequest,
    signal?: AbortSignal,
  ): Promise<ChatResponse> {
    const body = {
      model: this.config.model,
      messages: request.messages.map(toWireMessage),
      ...(request.tools?.length
        ? { tools: request.tools.map(toWireTool) }
        : {}),
    };

    const response = await this.send(body, signal);
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw new LlmError(
        `LLM request failed with status ${response.status}: ${detail}`,
        response.status,
      );
    }

    const parsed = responseSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (!parsed.success) {
      throw new LlmError('LLM returned a response with an unexpected shape');
    }

    const [choice] = parsed.data.choices;
    return {
      message: {
        content: choice.message.content ?? null,
        toolCalls: (choice.message.tool_calls ?? []).map((call) => ({
          id: call.id,
          name: call.function.name,
          arguments: call.function.arguments,
        })),
      },
      finishReason: choice.finish_reason ?? 'unknown',
      usage: {
        promptTokens: parsed.data.usage?.prompt_tokens ?? 0,
        completionTokens: parsed.data.usage?.completion_tokens ?? 0,
      },
    };
  }

  private async send(body: unknown, signal?: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    try {
      return await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      throw new LlmError(`LLM request could not be sent: ${reason}`);
    }
  }
}
