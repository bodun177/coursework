import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Candidate } from '../api/lookup'
import { CandidateCard } from './CandidateCard'

function candidate(overrides: Partial<Candidate['verification']> = {}): Candidate {
  return {
    partNumber: '028115561E',
    kind: 'oem',
    brand: 'VAG',
    verification: {
      status: 'confirmed',
      engineSupport: 2,
      reason: 'Номер знайдено поруч з авто на 2 незалежних сайтах',
      sources: [
        {
          url: 'https://shop.example.com/a',
          domain: 'example.com',
          vehicleMentioned: true,
          engineMatched: true,
          snippet: 'Audi A4 1.9 TDI 028 115 561 E',
        },
      ],
      ...overrides,
    },
  }
}

describe('CandidateCard', () => {
  it('shows the number, kind, brand and status', () => {
    render(<CandidateCard candidate={candidate()} />)

    expect(screen.getByText('028115561E')).toBeInTheDocument()
    expect(screen.getByText('Оригінальний номер')).toBeInTheDocument()
    expect(screen.getByText('VAG')).toBeInTheDocument()
    expect(screen.getByText('Підтверджено')).toBeInTheDocument()
  })

  it('labels analogs and the weaker statuses in words, not only colour', () => {
    const { rerender } = render(
      <CandidateCard
        candidate={{ ...candidate({ status: 'single_source' }), kind: 'analog' }}
      />,
    )
    expect(screen.getByText('Аналог')).toBeInTheDocument()
    expect(screen.getByText('Одне джерело: перевірте')).toBeInTheDocument()

    rerender(<CandidateCard candidate={candidate({ status: 'unverified', sources: [] })} />)
    expect(screen.getByText('Не підтверджено')).toBeInTheDocument()
  })

  it('shows the reason and the engine result', () => {
    const { rerender } = render(<CandidateCard candidate={candidate()} />)
    expect(screen.getByText(/незалежних сайтах/)).toBeInTheDocument()
    expect(screen.getByText('Двигун збігається: 2')).toBeInTheDocument()

    rerender(<CandidateCard candidate={candidate({ engineSupport: 0 })} />)
    expect(screen.getByText('Двигун не підтверджено')).toBeInTheDocument()
  })

  it('lists each source with its quote and a safe external link', () => {
    render(<CandidateCard candidate={candidate()} />)

    const link = screen.getByRole('link', { name: 'example.com' })
    expect(link).toHaveAttribute('href', 'https://shop.example.com/a')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(/Audi A4 1\.9 TDI 028 115 561 E/)).toBeInTheDocument()
  })

  it('does not render a link for an unsafe URL scheme', () => {
    render(
      <CandidateCard
        candidate={candidate({
          sources: [
            {
              url: 'javascript:alert(1)',
              domain: 'evil.example',
              vehicleMentioned: true,
              engineMatched: null,
              snippet: 'text',
            },
          ],
        })}
      />,
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('evil.example')).toBeInTheDocument()
  })
})
