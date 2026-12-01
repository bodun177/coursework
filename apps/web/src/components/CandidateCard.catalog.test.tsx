import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Candidate } from '../api/lookup'
import { CandidateCard } from './CandidateCard'

function candidate(catalog?: Candidate['catalog']): Candidate {
  return {
    partNumber: '028115561E',
    kind: 'oem',
    verification: {
      status: 'confirmed',
      engineSupport: 1,
      reason: 'Номер знайдено поруч з авто на 2 незалежних сайтах',
      sources: [],
    },
    ...(catalog ? { catalog } : {}),
  }
}

describe('CandidateCard catalog check', () => {
  it('says the number is in the catalog for this car, and lists the articles', () => {
    render(
      <CandidateCard
        candidate={candidate({
          status: 'fits',
          detail: 'У каталозі для цього авто: BOSCH 0 451 103 346',
        })}
      />,
    )

    expect(screen.getByText('Є в каталозі для цього авто')).toBeInTheDocument()
    expect(screen.getByText(/BOSCH 0 451 103 346/)).toBeInTheDocument()
  })

  it('warns when the catalog knows the number but not for this car', () => {
    render(<CandidateCard candidate={candidate({ status: 'does_not_fit' })} />)

    expect(screen.getByText('У каталозі, але не для цього авто')).toBeInTheDocument()
  })

  it('says the number is not in the catalog', () => {
    render(<CandidateCard candidate={candidate({ status: 'not_in_catalog' })} />)

    expect(screen.getByText('Немає в каталозі')).toBeInTheDocument()
  })

  it('shows nothing about the catalog when it was not checked', () => {
    const { rerender } = render(<CandidateCard candidate={candidate({ status: 'unchecked' })} />)
    expect(screen.queryByText(/каталог/i)).not.toBeInTheDocument()

    rerender(<CandidateCard candidate={candidate()} />)
    expect(screen.queryByText(/каталог/i)).not.toBeInTheDocument()
  })
})
