import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Inject,
  Logger,
  Post,
} from '@nestjs/common';
import { PartsLookupAgent } from '../agent/parts-lookup.agent.js';
import {
  CATALOG_SOURCE,
  type CatalogSource,
} from '../catalog/catalog.types.js';
import { z } from 'zod';
import { lookupInCatalog } from '../agent/catalog-lookup.js';
import type {
  CatalogSummary,
  LookupCandidate,
  LookupOutcome,
} from '../agent/lookup.types.js';
import { type LlmProvider, LLM_PROVIDER, LlmError } from '../llm/llm.types.js';
import {
  type SearchProvider,
  SEARCH_PROVIDER,
} from '../search/search.types.js';
import {
  catalogLookupRequestSchema,
  lookupRequestSchema,
} from './lookup.schema.js';

/** The answer of the database step alone. */
export interface CatalogLookupOutcome {
  readonly catalog: CatalogSummary;
  readonly candidates: readonly LookupCandidate[];
}

/** Validates a request body, or answers 400 listing what is wrong. */
function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new BadRequestException({ message: 'Invalid request', problems });
  }
  return parsed.data;
}

@Controller('lookup')
export class LookupController {
  private readonly logger = new Logger(LookupController.name);

  constructor(
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Inject(SEARCH_PROVIDER) private readonly search: SearchProvider,
    @Inject(CATALOG_SOURCE) private readonly catalog: CatalogSource,
  ) {}

  /** The database step alone: fast, so the page can show it while the web search runs. */
  @Post('catalog')
  async catalogLookup(@Body() body: unknown): Promise<CatalogLookupOutcome> {
    const { vehicleId, part } = parseBody(catalogLookupRequestSchema, body);
    const result = await lookupInCatalog(this.catalog, vehicleId, part);
    return {
      catalog: { status: result.status, products: result.products },
      candidates: result.candidates,
    };
  }

  @Post()
  async lookup(@Body() body: unknown): Promise<LookupOutcome> {
    const request = parseBody(lookupRequestSchema, body);

    try {
      return await new PartsLookupAgent(
        this.llm,
        this.search,
        {},
        this.catalog,
      ).lookup(request);
    } catch (error: unknown) {
      if (error instanceof LlmError) {
        this.logger.error(`AI service failed: ${error.message}`);
        throw new BadGatewayException(
          'The AI service is unavailable, try again later',
        );
      }
      throw error;
    }
  }
}
