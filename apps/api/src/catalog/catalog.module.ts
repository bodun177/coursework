import { Module } from '@nestjs/common';
import type { AppConfig } from '../config/app-config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { CatalogController } from './catalog.controller.js';
import { CATALOG_SOURCE } from './catalog.types.js';
import { MysqlExecutor } from './mysql-executor.js';
import { SQL_EXECUTOR, type SqlExecutor } from './sql-executor.js';
import {
  TecDocSqlSource,
  UnconfiguredCatalogSource,
} from './tecdoc-sql.source.js';

@Module({
  providers: [
    {
      // A separate provider so Nest closes the connection pool on shutdown.
      provide: SQL_EXECUTOR,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.catalog ? new MysqlExecutor(config.catalog) : null,
    },
    {
      provide: CATALOG_SOURCE,
      inject: [SQL_EXECUTOR],
      useFactory: (executor: SqlExecutor | null) =>
        executor
          ? new TecDocSqlSource(executor)
          : new UnconfiguredCatalogSource(),
    },
  ],
  controllers: [CatalogController],
  exports: [CATALOG_SOURCE],
})
export class CatalogModule {}
