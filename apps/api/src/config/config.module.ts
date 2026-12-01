import { Global, Module } from '@nestjs/common';
import { loadAppConfig } from './app-config.js';

/** Injection token for the validated, frozen AppConfig. */
export const APP_CONFIG = Symbol('APP_CONFIG');

@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadAppConfig(process.env) },
  ],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
