/** Provider-neutral chat types. Agent code depends on these, not on a vendor SDK. */

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  /** Raw JSON string produced by the model; callers must validate it. */
  readonly arguments: string;
}

export type ChatMessage =
  | { readonly role: 'system' | 'user'; readonly content: string }
  | {
      readonly role: 'assistant';
      readonly content: string | null;
      readonly toolCalls?: readonly ToolCall[];
    }
  | {
      readonly role: 'tool';
      readonly toolCallId: string;
      readonly content: string;
    };

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  /** JSON Schema of the tool arguments. */
  readonly parameters: Readonly<Record<string, unknown>>;
}

export interface ChatRequest {
  readonly messages: readonly ChatMessage[];
  readonly tools?: readonly ToolDefinition[];
}

export interface ChatResponse {
  readonly message: {
    readonly content: string | null;
    readonly toolCalls: readonly ToolCall[];
  };
  readonly finishReason: string;
  readonly usage: {
    readonly promptTokens: number;
    readonly completionTokens: number;
  };
}

export interface LlmProvider {
  chat(request: ChatRequest, signal?: AbortSignal): Promise<ChatResponse>;
}

/** Injection token for the configured LlmProvider. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export class LlmError extends Error {
  override readonly name = 'LlmError';

  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
