import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Candidate, CatalogSummary } from '../api/lookup'
import { ResultsPanel, type LookupState } from './ResultsPanel'

function candidate(partNumber: string, origin: Candidate['origin'], kind: Candidate['kind'] = 'analog'): Candidate {
  return {
    partNumber,
    kind,
    brand: kind === 'analog' ? 'BOSCH' : undefined,
    origin,
    catalog: { status: 'fits', detail: 'У каталозі для цього авто' },
    verification: {
      status: 'confirmed',
      sources: [],
      engineSupport: 0,
      reason: 'Привʼязано до цього авто в каталозі TecDoc',
    },
  }
}

const MATCHED: CatalogSummary = { status: 'matched', products: ['Масляный фильтр'] }

function done(catalog: CatalogSummary | undefined, candidates: Candidate[]): LookupState {
  return {
    phase: 'done',
    outcome: {
      ...(catalog ? { catalog } : {}),
      candidates,
      completed: true,
      searchesUsed: 2,
      stepsUsed: 3,
      tokens: { prompt: 1, completion: 1 },
    },
  }
}

describe('ResultsPanel: the database first, then the web', () => {
  it('shows what the database found while the web search is still running', () => {
    render(
      <ResultsPanel
        state={{
          phase: 'loading',
          catalog: { catalog: MATCHED, candidates: [candidate('0 451 103 346', 'catalog')] },
        }}
      />,
    )

    expect(screen.getByText('0 451 103 346')).toBeInTheDocument()
    expect(screen.getByText(/Шукаю додатково в інтернеті/)).toBeInTheDocument()
    expect(screen.getByText(/Масляный фильтр/)).toBeInTheDocument()
  })

  it('keeps the plain waiting message when the database found nothing to show yet', () => {
    render(<ResultsPanel state={{ phase: 'loading' }} />)

    expect(screen.getByText(/Шукаю в інтернеті та перевіряю/)).toBeInTheDocument()
  })

  it('does not claim a database result while only the web is running', () => {
    render(
      <ResultsPanel
        state={{ phase: 'loading', catalog: { catalog: { status: 'no_match', products: [] }, candidates: [] } }}
      />,
    )

    expect(screen.getByText(/Шукаю в інтернеті/)).toBeInTheDocument()
    expect(screen.queryByText(/Шукаю додатково/)).not.toBeInTheDocument()
  })

  it('names the kinds of part the catalog used', () => {
    render(<ResultsPanel state={done(MATCHED, [candidate('0 451 103 346', 'catalog')])} />)

    expect(screen.getByText(/Каталог TecDoc/)).toHaveTextContent('Масляный фильтр')
  })

  it('says when the catalog has no such part for the vehicle', () => {
    render(
      <ResultsPanel
        state={done({ status: 'no_match', products: [] }, [candidate('W 940/44', 'web')])}
      />,
    )

    expect(screen.getByText(/У каталозі TecDoc не знайдено/)).toBeInTheDocument()
  })

  it('says when the catalog could not be asked', () => {
    render(
      <ResultsPanel
        state={done({ status: 'unavailable', products: [] }, [candidate('W 940/44', 'web')])}
      />,
    )

    expect(screen.getByText(/Каталог TecDoc недоступний/)).toBeInTheDocument()
  })

  it('says nothing about the catalog when no vehicle was chosen from it', () => {
    render(<ResultsPanel state={done(undefined, [candidate('W 940/44', 'web')])} />)

    expect(screen.queryByText(/TecDoc не знайдено/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Каталог TecDoc недоступний/)).not.toBeInTheDocument()
  })

  it.each([
    ['catalog', 'З каталогу TecDoc'],
    ['web', 'З інтернету'],
    ['both', 'Каталог і інтернет'],
  ] as const)('labels a %s number as "%s"', (origin, label) => {
    render(<ResultsPanel state={done(MATCHED, [candidate('0 451 103 346', origin)])} />)

    expect(screen.getByText(label)).toBeInTheDocument()
  })
})
