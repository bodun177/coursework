import { z } from 'zod';

export interface LlmConfig {
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string;
}

export interface SearchConfig {
  readonly provider: 'tavily';
  readonly tavilyApiKey: string | undefined;
}

/** Read-only connection to the TecDoc MySQL database (auto-db.pro). */
export interface CatalogConfig {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
}

export interface AppConfig {
  readonly port: number;
  readonly llm: LlmConfig;
  readonly search: SearchConfig;
  /** Undefined when no catalog database is configured. */
  readonly catalog?: CatalogConfig;
}

/** Thrown at startup when the environment is invalid. Never contains secret values. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

const DEFAULT_PORT = 3000;
const DEFAULT_LLM_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_LLM_MODEL = 'deepseek-flash';
const DEFAULT_SQL_PORT = 3306;

/** `.env` files produce `KEY=` as an empty string; treat that as "not set". */
const emptyAsUndefined = (value: unknown) => (value === '' ? undefined : value);
const optionalString = z.preprocess(emptyAsUndefined, z.string().optional());

const envSchema = z.object({
  PORT: z.preprocess(
    emptyAsUndefined,
    z.coerce.number().int().min(1).max(65_535).default(DEFAULT_PORT),
  ),
  LLM_BASE_URL: z.preprocess(
    emptyAsUndefined,
    z.url().default(DEFAULT_LLM_BASE_URL),
  ),
  LLM_MODEL: z.preprocess(
    emptyAsUndefined,
    z.string().default(DEFAULT_LLM_MODEL),
  ),
  LLM_API_KEY: z.preprocess(
    emptyAsUndefined,
    z.string({ error: 'is required' }),
  ),
  SEARCH_PROVIDER: z.preprocess(
    emptyAsUndefined,
    z.literal('tavily').default('tavily'),
  ),
  TAVILY_API_KEY: optionalString,
  AUTODB_SQL_HOST: optionalString,
  AUTODB_SQL_PORT: z.preprocess(
    emptyAsUndefined,
    z.coerce.number().int().min(1).max(65_535).default(DEFAULT_SQL_PORT),
  ),
  AUTODB_SQL_DATABASE: optionalString,
  AUTODB_SQL_USER: optionalString,
  AUTODB_SQL_PASSWORD: optionalString,
});

type EnvValues = z.infer<typeof envSchema>;

/**
 * The catalog is optional, but half-configured is a mistake worth failing on:
 * either every connection variable is set, or none is.
 */
function buildCatalogConfig(values: EnvValues): CatalogConfig | undefined {
  const required = {
    AUTODB_SQL_HOST: values.AUTODB_SQL_HOST,
    AUTODB_SQL_DATABASE: values.AUTODB_SQL_DATABASE,
    AUTODB_SQL_USER: values.AUTODB_SQL_USER,
    AUTODB_SQL_PASSWORD: values.AUTODB_SQL_PASSWORD,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => value === undefined)
    .map(([name]) => name);

  if (missing.length === Object.keys(required).length) return undefined;
  if (missing.length > 0) {
    throw new ConfigError(
      `Invalid environment configuration: catalog database is partly configured, missing ${missing.join(', ')}`,
    );
  }

  return Object.freeze({
    host: required.AUTODB_SQL_HOST as string,
    port: values.AUTODB_SQL_PORT,
    database: required.AUTODB_SQL_DATABASE as string,
    user: required.AUTODB_SQL_USER as string,
    password: required.AUTODB_SQL_PASSWORD as string,
  });
}

/**
 * Validates environment variables and builds the app config.
 * Error messages name the variables and the problem, never the values.
 */
export function loadAppConfig(
  env: Readonly<Record<string, string | undefined>>,
): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new ConfigError(
      `Invalid environment configuration: ${problems.join('; ')}`,
    );
  }

  const values = parsed.data;
  const catalog = buildCatalogConfig(values);
  return Object.freeze({
    ...(catalog ? { catalog } : {}),
    port: values.PORT,
    llm: Object.freeze({
      baseUrl: values.LLM_BASE_URL,
      model: values.LLM_MODEL,
      apiKey: values.LLM_API_KEY,
    }),
    search: Object.freeze({
      provider: values.SEARCH_PROVIDER,
      tavilyApiKey: values.TAVILY_API_KEY,
    }),
  });
}
