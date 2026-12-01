import { Module } from '@nestjs/common';
import { CatalogModule } from './catalog/catalog.module.js';
import { AppConfigModule } from './config/config.module.js';
import { HealthController } from './health/health.controller.js';
import { LookupModule } from './lookup/lookup.module.js';
import { PartImageModule } from './part-image/part-image.module.js';

@Module({
  imports: [AppConfigModule, CatalogModule, LookupModule, PartImageModule],
  controllers: [HealthController],
})
export class AppModule {}
