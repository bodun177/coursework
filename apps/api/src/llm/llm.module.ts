import { Module } from '@nestjs/common';
import type { AppConfig } from '../config/app-config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { LLM_PROVIDER } from './llm.types.js';
import { OpenAiCompatibleLlmProvider } from './openai-compatible.provider.js';

@Module({
  providers: [
    {
      provide: LLM_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new OpenAiCompatibleLlmProvider(config.llm),
    },
  ],
  exports: [LLM_PROVIDER],
})
export class LlmModule {}
