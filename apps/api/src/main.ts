import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { AppConfig } from './config/app-config.js';
import { APP_CONFIG } from './config/config.module.js';
import { configureApp } from './configure-app.js';

/** Root .env of the monorepo (apps/api/dist/main.js -> ../../../.env). */
const ROOT_ENV_FILE = resolve(import.meta.dirname, '../../../.env');

function loadEnvFile(): void {
  if (existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
}

async function bootstrap(): Promise<void> {
  loadEnvFile();
  const app = configureApp(await NestFactory.create(AppModule));
  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.port);
}
await bootstrap();
