import { afterEach, describe, expect, it, vi } from 'vitest'
import { LookupError, requestCatalogLookup, requestLookup } from './lookup'

function candidate(partNumber: string, origin?: string) {
  return {
    partNumber,
    kind: 'analog',
    brand: 'BOSCH',
    ...(origin === undefined ? {} : { origin }),
    catalog: { status: 'fits', detail: 'У каталозі для цього авто: BOSCH' },
    verification: { status: 'confirmed', sources: [], engineSupport: 0, reason: 'Привʼязано' },
  }
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => Promise.resolve(handler(url, init)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('requestCatalogLookup', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts the vehicle and the part to the database endpoint', async () => {
    const fetchMock = mockFetch(() =>
      Response.json({
        catalog: { status: 'matched', products: ['Масляный фильтр'] },
        candidates: [candidate('0 451 103 346', 'catalog')],
      }),
    )

    const result = await requestCatalogLookup({ vehicleId: 4618, part: 'оливний фільтр' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/lookup/catalog')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ vehicleId: 4618, part: 'оливний фільтр' })
    expect(result.catalog).toEqual({ status: 'matched', products: ['Масляный фильтр'] })
    expect(result.candidates[0]).toMatchObject({ partNumber: '0 451 103 346', origin: 'catalog' })
  })

  it('fails with a readable message when the server rejects the request', async () => {
    mockFetch(() => Response.json({ message: 'x' }, { status: 400 }))

    await expect(requestCatalogLookup({ vehicleId: 1, part: 'xx' })).rejects.toBeInstanceOf(LookupError)
  })

  it('fails on a response in an unknown format', async () => {
    mockFetch(() => Response.json({ nope: true }))

    await expect(requestCatalogLookup({ vehicleId: 1, part: 'xx' })).rejects.toBeInstanceOf(LookupError)
  })

  it('fails with a readable message when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network'))))

    await expect(requestCatalogLookup({ vehicleId: 1, part: 'xx' })).rejects.toThrow(/зʼєднатися/)
  })
})

describe('requestLookup with the catalog step', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the catalog summary and where each number came from', async () => {
    mockFetch(() =>
      Response.json({
        catalog: { status: 'matched', products: ['Масляный фильтр'] },
        candidates: [candidate('0 451 103 346', 'both'), candidate('W 940/44', 'web')],
        completed: true,
        searchesUsed: 2,
        stepsUsed: 3,
        tokens: { prompt: 1, completion: 1 },
      }),
    )

    const outcome = await requestLookup({
      vehicle: { make: 'Audi', model: 'A4' },
      part: 'оливний фільтр',
      vehicleId: 4618,
    })

    expect(outcome.catalog?.status).toBe('matched')
    expect(outcome.candidates.map((item) => item.origin)).toEqual(['both', 'web'])
  })

  it('still reads an answer from an older server that knows nothing of the catalog step', async () => {
    mockFetch(() =>
      Response.json({
        candidates: [candidate('0 451 103 346')],
        completed: true,
        searchesUsed: 1,
        stepsUsed: 2,
        tokens: { prompt: 1, completion: 1 },
      }),
    )

    const outcome = await requestLookup({ vehicle: { make: 'Audi', model: 'A4' }, part: 'оливний фільтр' })

    expect(outcome.catalog).toBeUndefined()
    expect(outcome.candidates[0].origin).toBeUndefined()
  })
})
