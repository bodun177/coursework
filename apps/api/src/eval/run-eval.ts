/**
 * Measures how far the AI agent's web evidence can be trusted, using the TecDoc catalog as the
 * reference: for a handful of vehicles and parts it runs the agent and compares what the web
 * said with what the catalog says. Run with `npm run eval` after `npm run build`.
 * It spends real DeepSeek and Tavily credits (a few cents per run).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LookupRequest } from '../agent/lookup.types.js';
import { PartsLookupAgent } from '../agent/parts-lookup.agent.js';
import type {
  CatalogSource,
  CatalogVehicle,
} from '../catalog/catalog.types.js';
import { MysqlExecutor } from '../catalog/mysql-executor.js';
import { TecDocSqlSource } from '../catalog/tecdoc-sql.source.js';
import { loadAppConfig } from '../config/app-config.js';
import { OpenAiCompatibleLlmProvider } from '../llm/openai-compatible.provider.js';
import { TavilySearchProvider } from '../search/tavily.provider.js';
import { summarize, type EvalRun } from './summarize.js';

/** apps/api/dist/eval -> repository root. */
const ROOT = resolve(import.meta.dirname, '../../../..');
const CONCURRENCY = 3;
const ENGINE_WORDS = 2;

interface VehicleSpec {
  readonly makeId: number;
  readonly modelId: number;
  /** Picks the modification by name; the first one is used when nothing matches. */
  readonly vehicle: RegExp;
}

interface PartSpec {
  /** Exact product name in the catalog (Russian). */
  readonly product: string;
  /** What the seller would type. */
  readonly text: string;
}

const VEHICLES: readonly VehicleSpec[] = [
  { makeId: 5, modelId: 253, vehicle: /1\.9 TDI$/ }, // Audi A4 B5
  { makeId: 121, modelId: 1994, vehicle: /1\.9 TDI/ }, // VW Golf IV
  { makeId: 106, modelId: 5120, vehicle: /1\.6/ }, // Skoda Octavia II
  { makeId: 16, modelId: 3397, vehicle: /320 d/i }, // BMW 3 E46
  { makeId: 93, modelId: 6734, vehicle: /1\.5 dCi/i }, // Renault Logan I
  { makeId: 36, modelId: 5210, vehicle: /1\.6/ }, // Ford Focus II
];

const PARTS: readonly PartSpec[] = [
  { product: 'Масляный фильтр', text: 'оливний фільтр' },
  { product: 'Воздушный фильтр', text: 'повітряний фільтр' },
];

function engineOf(vehicle: CatalogVehicle, prefix: string): string {
  const rest = vehicle.name.startsWith(prefix)
    ? vehicle.name.slice(prefix.length)
    : vehicle.name;
  return rest
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, ENGINE_WORDS)
    .join(' ');
}

async function buildRequest(
  catalog: CatalogSource,
  spec: VehicleSpec,
  part: PartSpec,
): Promise<{ label: string; request: LookupRequest }> {
  const [makes, models, vehicles] = await Promise.all([
    catalog.listMakes(),
    catalog.listModels(spec.makeId),
    catalog.listVehicles(spec.modelId),
  ]);
  const make = makes.find((item) => item.id === spec.makeId);
  const model = models.find((item) => item.id === spec.modelId);
  const vehicle =
    vehicles.find((item) => spec.vehicle.test(item.name)) ?? vehicles[0];
  if (!make || !model || !vehicle)
    throw new Error(`Catalog has no match for model ${spec.modelId}`);

  const engine = engineOf(vehicle, `${make.name} ${model.name}`);
  return {
    label: `${vehicle.name} / ${part.product}`,
    request: {
      vehicle: {
        make: make.name,
        model: model.name,
        ...(engine ? { engine } : {}),
        ...(vehicle.fuel ? { fuel: vehicle.fuel } : {}),
        ...(vehicle.powerKw === undefined ? {} : { powerKw: vehicle.powerKw }),
      },
      part: part.text,
      vehicleId: vehicle.id,
    },
  };
}

async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = Array.from<R>({ length: items.length });
  let next = 0;
  const worker = async () => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

function percent(value: number | null): string {
  return value === null ? 'n/a' : `${Math.round(value * 100)}%`;
}

async function main(): Promise<void> {
  const envFile = resolve(ROOT, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const config = loadAppConfig(process.env);
  if (!config.catalog || !config.search.tavilyApiKey) {
    throw new Error(
      'The evaluation needs the catalog database and TAVILY_API_KEY in .env',
    );
  }

  const executor = new MysqlExecutor(config.catalog);
  const catalog = new TecDocSqlSource(executor);
  const agent = new PartsLookupAgent(
    new OpenAiCompatibleLlmProvider(config.llm),
    new TavilySearchProvider(config.search.tavilyApiKey),
    {},
    catalog,
  );

  try {
    const scenarios = await Promise.all(
      VEHICLES.flatMap((vehicle) =>
        PARTS.map((part) => buildRequest(catalog, vehicle, part)),
      ),
    );
    console.log(
      `Running ${scenarios.length} scenarios, ${CONCURRENCY} at a time...`,
    );

    const runs = await mapPool(
      scenarios,
      CONCURRENCY,
      async ({ label, request }): Promise<EvalRun> => {
        const started = Date.now();
        try {
          const outcome = await agent.lookup(request);
          const run: EvalRun = {
            label,
            completed: outcome.completed,
            // Numbers only the catalog listed carry no web evidence: counting them would
            // inflate exactly what this measures, how far the web can be trusted.
            candidates: outcome.candidates
              .filter((c) => c.origin !== 'catalog')
              .map((c) => ({
                web: c.verification.status,
                catalog: c.catalog.status,
              })),
            searches: outcome.searchesUsed,
            tokens: outcome.tokens.prompt + outcome.tokens.completion,
            ms: Date.now() - started,
          };
          console.log(`  done: ${label} (${run.candidates.length} candidates)`);
          return run;
        } catch (error: unknown) {
          console.log(
            `  FAILED: ${label}: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
          return {
            label,
            completed: false,
            candidates: [],
            searches: 0,
            tokens: 0,
            ms: Date.now() - started,
          };
        }
      },
    );

    const summary = summarize(runs);
    console.log(
      '\nCandidates by web verdict (rows) and catalog verdict (columns):',
    );
    console.table(summary.matrix);
    console.log(
      `runs: ${summary.runs}, completed: ${summary.completedRuns}, candidates: ${summary.candidates}`,
    );
    console.log(
      `runs with at least one catalog-confirmed part: ${percent(summary.hitRate)}`,
    );
    for (const [status, value] of Object.entries(
      summary.precisionByWebStatus,
    )) {
      console.log(
        `web "${status}" candidates the catalog agrees with: ${percent(value)}`,
      );
    }
    console.log(
      `average per run: ${summary.avgSearches?.toFixed(1)} searches, ${Math.round(summary.avgTokens ?? 0)} tokens, ${summary.avgSeconds?.toFixed(0)} s`,
    );

    const outDir = resolve(ROOT, 'apps/api/eval-results');
    mkdirSync(outDir, { recursive: true });
    const file = resolve(
      outDir,
      `${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
    );
    writeFileSync(file, JSON.stringify({ summary, runs }, null, 2));
    console.log(`\nSaved ${file}`);
  } finally {
    await executor.onModuleDestroy();
  }
}

await main();
