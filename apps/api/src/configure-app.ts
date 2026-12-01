import { INestApplication } from '@nestjs/common';

export const API_PREFIX = 'api';

/** Shared app setup, used by main.ts and e2e tests so both behave the same. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix(API_PREFIX);
  return app;
}
