import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestLookup } from './lookup'

const OUTCOME = {
  candidates: [
    {
      partNumber: '028115561E',
      kind: 'oem',
      verification: { status: 'confirmed', engineSupport: 1, reason: 'ok', sources: [] },
      catalog: { status: 'fits', detail: 'У каталозі для цього авто: BOSCH 0 451 103 346' },
    },
  ],
  completed: true,
  searchesUsed: 1,
  stepsUsed: 2,
  tokens: { prompt: 1, completion: 1 },
}

describe('requestLookup with the catalog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the catalog vehicle id and returns the catalog check of each candidate', async () => {
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(Response.json(OUTCOME, { status: 201 })),
    )
    vi.stubGlobal('fetch', fetchMock)

    const outcome = await requestLookup({
      vehicle: { make: 'AUDI', model: 'A4' },
      part: 'оливний фільтр',
      vehicleId: 4618,
    })

    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ vehicleId: 4618 })
    expect(outcome.candidates[0].catalog).toEqual({
      status: 'fits',
      detail: 'У каталозі для цього авто: BOSCH 0 451 103 346',
    })
  })

  it('accepts a response from a server that has no catalog check', async () => {
    const withoutCatalog = {
      ...OUTCOME,
      candidates: [{ ...OUTCOME.candidates[0], catalog: undefined }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(withoutCatalog, { status: 201 }))),
    )

    const outcome = await requestLookup({ vehicle: { make: 'AUDI', model: 'A4' }, part: 'фільтр' })

    expect(outcome.candidates[0].catalog).toBeUndefined()
  })
})
