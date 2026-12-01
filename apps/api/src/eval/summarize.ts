import type { CatalogStatus } from '../agent/lookup.types.js';
import type { VerificationStatus } from '../verification/verification.types.js';

/** One candidate: what the web evidence said and what the TecDoc catalog said. */
export interface EvalCandidate {
  readonly web: VerificationStatus;
  readonly catalog: CatalogStatus;
}

/** The outcome of one agent run for one (vehicle, part) scenario. */
export interface EvalRun {
  readonly label: string;
  readonly completed: boolean;
  readonly candidates: readonly EvalCandidate[];
  readonly searches: number;
  readonly tokens: number;
  readonly ms: number;
}

type Matrix = Record<VerificationStatus, Record<CatalogStatus, number>>;

export interface EvalSummary {
  readonly runs: number;
  readonly completedRuns: number;
  /** Share of runs in which at least one candidate is confirmed by the catalog. */
  readonly hitRate: number | null;
  readonly candidates: number;
  /** Candidate counts: rows are the web verdict, columns are the catalog verdict. */
  readonly matrix: Matrix;
  /**
   * For each web verdict: of the candidates the catalog could judge, the share it says fit.
   * Null when the catalog judged none of them.
   */
  readonly precisionByWebStatus: Record<VerificationStatus, number | null>;
  readonly avgSearches: number | null;
  readonly avgTokens: number | null;
  readonly avgSeconds: number | null;
}

const WEB_STATUSES: readonly VerificationStatus[] = [
  'confirmed',
  'single_source',
  'unverified',
];
const CATALOG_STATUSES: readonly CatalogStatus[] = [
  'fits',
  'does_not_fit',
  'not_in_catalog',
  'unchecked',
];

function emptyMatrix(): Matrix {
  const row = () =>
    Object.fromEntries(CATALOG_STATUSES.map((status) => [status, 0]));
  return Object.fromEntries(
    WEB_STATUSES.map((status) => [status, row()]),
  ) as Matrix;
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function precision(fits: number, doesNotFit: number): number | null {
  const judged = fits + doesNotFit;
  return judged === 0 ? null : fits / judged;
}

/** Turns many agent runs into the numbers that say how far the web evidence can be trusted. */
export function summarize(runs: readonly EvalRun[]): EvalSummary {
  const matrix = emptyMatrix();
  for (const run of runs) {
    for (const candidate of run.candidates) {
      matrix[candidate.web][candidate.catalog] += 1;
    }
  }

  const hits = runs.filter((run) =>
    run.candidates.some((c) => c.catalog === 'fits'),
  ).length;
  const seconds = average(runs.map((run) => run.ms));

  return {
    runs: runs.length,
    completedRuns: runs.filter((run) => run.completed).length,
    hitRate: runs.length === 0 ? null : hits / runs.length,
    candidates: runs.reduce((sum, run) => sum + run.candidates.length, 0),
    matrix,
    precisionByWebStatus: Object.fromEntries(
      WEB_STATUSES.map((status) => [
        status,
        precision(matrix[status].fits, matrix[status].does_not_fit),
      ]),
    ) as Record<VerificationStatus, number | null>,
    avgSearches: average(runs.map((run) => run.searches)),
    avgTokens: average(runs.map((run) => run.tokens)),
    avgSeconds: seconds === null ? null : seconds / 1000,
  };
}
