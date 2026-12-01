import { Module } from '@nestjs/common';
import type { AppConfig } from '../config/app-config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { IMAGE_SEARCH_PROVIDER, SEARCH_PROVIDER } from './search.types.js';
import {
  TavilySearchProvider,
  UnconfiguredSearchProvider,
} from './tavily.provider.js';

@Module({
  providers: [
    {
      provide: SEARCH_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.search.tavilyApiKey
          ? new TavilySearchProvider(config.search.tavilyApiKey)
          : new UnconfiguredSearchProvider(),
    },
    // The same Tavily (or unconfigured) instance also searches for pictures.
    { provide: IMAGE_SEARCH_PROVIDER, useExisting: SEARCH_PROVIDER },
  ],
  exports: [SEARCH_PROVIDER, IMAGE_SEARCH_PROVIDER],
})
export class SearchModule {}
