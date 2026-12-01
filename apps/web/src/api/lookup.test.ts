import { afterEach, describe, expect, it, vi } from 'vitest'
import { LookupError, requestLookup } from './lookup'

const REQUEST = {
  vehicle: { make: 'Audi', model: 'A4', year: 1996 },
  part: 'оливний фільтр',
}

const OUTCOME = {
  candidates: [
    {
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
      },
    },
  ],
  completed: true,
  searchesUsed: 3,
  stepsUsed: 4,
  tokens: { prompt: 1000, completion: 200 },
}

function mockFetch(response: Promise<Response>) {
  const fetchMock = vi.fn(() => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('requestLookup', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts the request as JSON and returns the parsed outcome', async () => {
    const fetchMock = mockFetch(Promise.resolve(Response.json(OUTCOME, { status: 201 })))

    const outcome = await requestLookup(REQUEST)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/lookup')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual(REQUEST)
    expect(outcome.candidates[0].partNumber).toBe('028115561E')
    expect(outcome.completed).toBe(true)
  })

  it('explains a 400 response as a data problem', async () => {
    mockFetch(Promise.resolve(Response.json({ message: 'Invalid request' }, { status: 400 })))

    await expect(requestLookup(REQUEST)).rejects.toThrow(LookupError)
    await expect(requestLookup(REQUEST)).rejects.toThrow(/введені дані/i)
  })

  it('explains a 502 response as an unavailable AI service', async () => {
    mockFetch(Promise.resolve(Response.json({ message: 'x' }, { status: 502 })))

    await expect(requestLookup(REQUEST)).rejects.toThrow(/недоступн/i)
  })

  it('reports a network failure', async () => {
    mockFetch(Promise.reject(new TypeError('fetch failed')))

    await expect(requestLookup(REQUEST)).rejects.toThrow(/зʼєднатися/i)
  })

  it('rejects a response with an unexpected shape', async () => {
    mockFetch(Promise.resolve(Response.json({ candidates: 'nope' }, { status: 201 })))

    await expect(requestLookup(REQUEST)).rejects.toThrow(LookupError)
  })
})
