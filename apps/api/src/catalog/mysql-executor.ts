import type { OnModuleDestroy } from '@nestjs/common';
import { createPool, type Pool } from 'mysql2/promise';
import type { CatalogConfig } from '../config/app-config.js';
import type { SqlExecutor, SqlRow } from './sql-executor.js';

const CONNECT_TIMEOUT_MS = 15_000;
const QUERY_TIMEOUT_MS = 30_000;
const MAX_CONNECTIONS = 4;
const MAX_QUEUED_REQUESTS = 50;

/** Pooled, parameterized MySQL access. The configured account only has SELECT rights. */
export class MysqlExecutor implements SqlExecutor, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(config: CatalogConfig) {
    this.pool = createPool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      connectionLimit: MAX_CONNECTIONS,
      queueLimit: MAX_QUEUED_REQUESTS,
      waitForConnections: true,
      connectTimeout: CONNECT_TIMEOUT_MS,
      enableKeepAlive: true,
    });
  }

  async query(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<readonly SqlRow[]> {
    const [rows] = await this.pool.query({ sql, timeout: QUERY_TIMEOUT_MS }, [
      ...params,
    ]);
    return rows as SqlRow[];
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
