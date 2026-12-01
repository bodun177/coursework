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
import type { LookupOutcome } from '../agent/lookup.types.js';
import { type LlmProvider, LLM_PROVIDER, LlmError } from '../llm/llm.types.js';
import {
  type SearchProvider,
  SEARCH_PROVIDER,
} from '../search/search.types.js';
import { lookupRequestSchema } from './lookup.schema.js';

@Controller('lookup')
export class LookupController {
  private readonly logger = new Logger(LookupController.name);

  constructor(
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Inject(SEARCH_PROVIDER) private readonly search: SearchProvider,
    @Inject(CATALOG_SOURCE) private readonly catalog: CatalogSource,
  ) {}

  @Post()
  async lookup(@Body() body: unknown): Promise<LookupOutcome> {
    const parsed = lookupRequestSchema.safeParse(body);
    if (!parsed.success) {
      const problems = parsed.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      );
      throw new BadRequestException({ message: 'Invalid request', problems });
    }

    try {
      return await new PartsLookupAgent(
        this.llm,
        this.search,
        {},
        this.catalog,
      ).lookup(parsed.data);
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
