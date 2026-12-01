export type SqlRow = Readonly<Record<string, unknown>>;

/**
 * The only thing the catalog needs from a database: run a parameterized, read-only query.
 * Keeping it this small lets tests use a fake instead of a real MySQL server.
 */
export interface SqlExecutor {
  query(sql: string, params?: readonly unknown[]): Promise<readonly SqlRow[]>;
}

/** Injection token for the catalog's SqlExecutor. */
export const SQL_EXECUTOR = Symbol('SQL_EXECUTOR');
