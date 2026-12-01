import { summarize, type EvalRun } from './summarize.js';

function run(overrides: Partial<EvalRun> = {}): EvalRun {
  return {
    label: 'AUDI A4 / Масляный фильтр',
    completed: true,
    candidates: [],
    searches: 4,
    tokens: 10_000,
    ms: 30_000,
    ...overrides,
  };
}

describe('summarize', () => {
  it('counts candidates by web status and catalog verdict', () => {
    const summary = summarize([
      run({
        candidates: [
          { web: 'confirmed', catalog: 'fits' },
          { web: 'confirmed', catalog: 'does_not_fit' },
          { web: 'confirmed', catalog: 'does_not_fit' },
          { web: 'single_source', catalog: 'not_in_catalog' },
        ],
      }),
    ]);

    expect(summary.candidates).toBe(4);
    expect(summary.matrix.confirmed).toEqual({
      fits: 1,
      does_not_fit: 2,
      not_in_catalog: 0,
      unchecked: 0,
    });
    expect(summary.matrix.single_source.not_in_catalog).toBe(1);
    expect(summary.matrix.unverified.fits).toBe(0);
  });

  it('computes precision of each web status among candidates the catalog could judge', () => {
    const summary = summarize([
      run({
        candidates: [
          { web: 'confirmed', catalog: 'fits' },
          { web: 'confirmed', catalog: 'does_not_fit' },
          { web: 'confirmed', catalog: 'does_not_fit' },
          { web: 'confirmed', catalog: 'not_in_catalog' },
          { web: 'single_source', catalog: 'fits' },
        ],
      }),
    ]);

    expect(summary.precisionByWebStatus.confirmed).toBeCloseTo(1 / 3);
    expect(summary.precisionByWebStatus.single_source).toBe(1);
    expect(summary.precisionByWebStatus.unverified).toBeNull();
  });

  it('counts the share of runs that found at least one part the catalog confirms', () => {
    const summary = summarize([
      run({ candidates: [{ web: 'confirmed', catalog: 'fits' }] }),
      run({ candidates: [{ web: 'confirmed', catalog: 'does_not_fit' }] }),
      run({ completed: false, candidates: [] }),
      run({ candidates: [{ web: 'single_source', catalog: 'fits' }] }),
    ]);

    expect(summary.runs).toBe(4);
    expect(summary.completedRuns).toBe(3);
    expect(summary.hitRate).toBe(0.5);
  });

  it('averages searches, tokens and seconds over all runs', () => {
    const summary = summarize([
      run({ searches: 2, tokens: 1000, ms: 10_000 }),
      run({ searches: 6, tokens: 3000, ms: 30_000 }),
    ]);

    expect(summary.avgSearches).toBe(4);
    expect(summary.avgTokens).toBe(2000);
    expect(summary.avgSeconds).toBe(20);
  });

  it('handles an empty list without producing NaN', () => {
    const summary = summarize([]);

    expect(summary.runs).toBe(0);
    expect(summary.hitRate).toBeNull();
    expect(summary.avgSearches).toBeNull();
    expect(summary.precisionByWebStatus.confirmed).toBeNull();
  });
});
