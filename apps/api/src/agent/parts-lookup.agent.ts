import { z } from 'zod';
import type { ChatMessage, LlmProvider, ToolCall } from '../llm/llm.types.js';
import {
  SearchError,
  type SearchProvider,
  type SearchResult,
} from '../search/search.types.js';
import { normalizePartNumber } from '../verification/part-number.js';
import type {
  SourcePage,
  VerificationStatus,
} from '../verification/verification.types.js';
import { verifyCandidate } from '../verification/verifier.js';
import {
  buildUserMessage,
  SUBMIT_TOOL,
  SYSTEM_PROMPT,
  TOOLS,
  WEB_SEARCH_TOOL,
} from './agent-prompt.js';
import type { CatalogSource } from '../catalog/catalog.types.js';
import { checkCandidateInCatalog } from './catalog-check.js';
import type {
  CatalogStatus,
  LookupCandidate,
  LookupOutcome,
  LookupRequest,
} from './lookup.types.js';

export interface AgentLimits {
  readonly maxSteps: number;
  readonly maxSearches: number;
}

const DEFAULT_LIMITS: AgentLimits = { maxSteps: 6, maxSearches: 6 };
const MAX_CANDIDATES = 10;
/** How much of each page is shown to the model; verification always uses the full text. */
const EXCERPT_LENGTH = 1500;

const STATUS_ORDER: Readonly<Record<VerificationStatus, number>> = {
  confirmed: 0,
  single_source: 1,
  unverified: 2,
};

/** A number the catalog links to the vehicle beats everything; one it rules out goes last. */
const CATALOG_ORDER: Readonly<Record<CatalogStatus, number>> = {
  fits: 0,
  unchecked: 1,
  not_in_catalog: 1,
  does_not_fit: 2,
};

function compareCandidates(
  left: LookupCandidate,
  right: LookupCandidate,
): number {
  return (
    CATALOG_ORDER[left.catalog.status] - CATALOG_ORDER[right.catalog.status] ||
    STATUS_ORDER[left.verification.status] -
      STATUS_ORDER[right.verification.status]
  );
}

const searchArgsSchema = z.object({ query: z.string().trim().min(1) });
const submitArgsSchema = z.object({
  candidates: z
    .array(
      z.object({
        partNumber: z.string().trim().min(1).max(60),
        kind: z.enum(['oem', 'analog']),
        brand: z.string().trim().max(60).optional(),
      }),
    )
    .max(MAX_CANDIDATES * 2),
});

type SubmittedCandidate = z.infer<
  typeof submitArgsSchema
>['candidates'][number];

interface RunState {
  readonly messages: ChatMessage[];
  readonly pages: SourcePage[];
  submitted: SubmittedCandidate[] | null;
  searchesUsed: number;
  stepsUsed: number;
  promptTokens: number;
  completionTokens: number;
}

function parseArguments<T>(
  schema: z.ZodType<T>,
  raw: string,
): { ok: true; value: T } | { ok: false } {
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

function formatSearchResults(results: readonly SearchResult[]): string {
  if (results.length === 0) return 'No results.';
  return results
    .map((item) => {
      const excerpt = (item.rawContent ?? item.content).slice(
        0,
        EXCERPT_LENGTH,
      );
      return `URL: ${item.url}\nTitle: ${item.title}\n${excerpt}`;
    })
    .join('\n\n---\n\n');
}

function mergeDuplicates(
  candidates: readonly SubmittedCandidate[],
): SubmittedCandidate[] {
  const byNumber = new Map<string, SubmittedCandidate>();
  for (const candidate of candidates) {
    const key = normalizePartNumber(candidate.partNumber);
    const existing = byNumber.get(key);
    if (existing === undefined) {
      byNumber.set(key, candidate);
    } else if (existing.brand === undefined && candidate.brand !== undefined) {
      byNumber.set(key, { ...existing, brand: candidate.brand });
    }
  }
  return [...byNumber.values()].slice(0, MAX_CANDIDATES);
}

/**
 * Lets a language model search the web for part numbers, then checks every number it
 * proposes against the pages it actually read. Trust comes from that check, not the model.
 */
export class PartsLookupAgent {
  private readonly limits: AgentLimits;

  constructor(
    private readonly llm: LlmProvider,
    private readonly search: SearchProvider,
    limits: Partial<AgentLimits> = {},
    private readonly catalog?: CatalogSource,
  ) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  async lookup(
    request: LookupRequest,
    signal?: AbortSignal,
  ): Promise<LookupOutcome> {
    const state: RunState = {
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserMessage(request) },
      ],
      pages: [],
      submitted: null,
      searchesUsed: 0,
      stepsUsed: 0,
      promptTokens: 0,
      completionTokens: 0,
    };

    const note = await this.runLoop(state, signal);
    return await this.buildOutcome(request, state, note);
  }

  /** Runs model steps until the model submits, stops, or the step limit is hit. */
  private async runLoop(
    state: RunState,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    while (state.stepsUsed < this.limits.maxSteps) {
      state.stepsUsed += 1;
      const response = await this.llm.chat(
        { messages: [...state.messages], tools: TOOLS },
        signal,
      );
      state.promptTokens += response.usage.promptTokens;
      state.completionTokens += response.usage.completionTokens;

      const { toolCalls } = response.message;
      if (toolCalls.length === 0) {
        return 'Модель завершила роботу без списку кандидатів';
      }

      state.messages.push({
        role: 'assistant',
        content: response.message.content,
        toolCalls,
      });
      for (const call of toolCalls) {
        const output = await this.runTool(call, state, signal);
        state.messages.push({
          role: 'tool',
          toolCallId: call.id,
          content: output,
        });
      }
      if (state.submitted !== null) return undefined;
    }
    return 'Досягнуто ліміт кроків агента, результат неповний';
  }

  private async runTool(
    call: ToolCall,
    state: RunState,
    signal?: AbortSignal,
  ): Promise<string> {
    if (call.name === WEB_SEARCH_TOOL)
      return this.runSearch(call, state, signal);
    if (call.name === SUBMIT_TOOL) return this.runSubmit(call, state);
    return `Unknown tool: ${call.name}`;
  }

  private async runSearch(
    call: ToolCall,
    state: RunState,
    signal?: AbortSignal,
  ): Promise<string> {
    const args = parseArguments(searchArgsSchema, call.arguments);
    if (!args.ok) return 'Invalid arguments: expected {"query": string}';
    if (state.searchesUsed >= this.limits.maxSearches) {
      return 'Search limit reached. Submit your candidates now.';
    }

    state.searchesUsed += 1;
    try {
      const results = await this.search.search(
        args.value.query,
        { includeRawContent: true },
        signal,
      );
      for (const item of results) {
        state.pages.push({
          url: item.url,
          text: item.rawContent ?? item.content,
        });
      }
      return formatSearchResults(results);
    } catch (error: unknown) {
      if (error instanceof SearchError)
        return `Search failed: ${error.message}`;
      throw error;
    }
  }

  private runSubmit(call: ToolCall, state: RunState): string {
    const args = parseArguments(submitArgsSchema, call.arguments);
    if (!args.ok)
      return 'Invalid arguments: each candidate needs partNumber and kind (oem|analog)';
    state.submitted = args.value.candidates;
    return 'Candidates received.';
  }

  private async buildOutcome(
    request: LookupRequest,
    state: RunState,
    note: string | undefined,
  ): Promise<LookupOutcome> {
    const candidates: LookupCandidate[] = await Promise.all(
      mergeDuplicates(state.submitted ?? []).map(
        async (candidate): Promise<LookupCandidate> => ({
          partNumber: candidate.partNumber,
          kind: candidate.kind,
          ...(candidate.brand ? { brand: candidate.brand } : {}),
          verification: verifyCandidate(
            candidate.partNumber,
            request.vehicle,
            state.pages,
          ),
          catalog: await checkCandidateInCatalog(
            candidate.partNumber,
            request.vehicleId,
            this.catalog,
          ),
        }),
      ),
    );
    candidates.sort(compareCandidates);

    return {
      candidates,
      completed: state.submitted !== null,
      ...(note ? { note } : {}),
      searchesUsed: state.searchesUsed,
      stepsUsed: state.stepsUsed,
      tokens: {
        prompt: state.promptTokens,
        completion: state.completionTokens,
      },
    };
  }
}
