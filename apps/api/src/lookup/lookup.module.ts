import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { SearchModule } from '../search/search.module.js';
import { LookupController } from './lookup.controller.js';

@Module({
  imports: [CatalogModule, LlmModule, SearchModule],
  controllers: [LookupController],
})
export class LookupModule {}
