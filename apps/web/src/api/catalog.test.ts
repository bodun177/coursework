import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CatalogError,
  fetchArticles,
  fetchMakes,
  fetchModels,
  fetchVehicles,
} from './catalog'

function mockFetch(response: Promise<Response>) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function lastUrl(fetchMock: ReturnType<typeof mockFetch>): string {
  return fetchMock.mock.calls.at(-1)?.[0] ?? ''
}

describe('catalog api', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetches makes', async () => {
    const fetchMock = mockFetch(Promise.resolve(Response.json([{ id: 5, name: 'AUDI' }])))

    const makes = await fetchMakes()

    expect(lastUrl(fetchMock)).toBe('/api/catalog/makes')
    expect(makes).toEqual([{ id: 5, name: 'AUDI' }])
  })

  it('fetches models of a make', async () => {
    const fetchMock = mockFetch(
      Promise.resolve(Response.json([{ id: 253, name: 'A4', years: '1994 - 2001' }])),
    )

    const models = await fetchModels(5)

    expect(lastUrl(fetchMock)).toBe('/api/catalog/models?makeId=5')
    expect(models[0].name).toBe('A4')
  })

  it('fetches vehicles with registration-document attributes', async () => {
    const fetchMock = mockFetch(
      Promise.resolve(
        Response.json([
          {
            id: 4618,
            name: 'AUDI A4 1.9 TDI',
            years: '01.1995 - 11.2000',
            powerKw: 66,
            capacityCcm: 1896,
            fuel: 'Дизель',
            engineCodes: ['1Z', 'AHU'],
          },
        ]),
      ),
    )

    const vehicles = await fetchVehicles(253)

    expect(lastUrl(fetchMock)).toBe('/api/catalog/vehicles?modelId=253')
    expect(vehicles[0]).toMatchObject({ id: 4618, powerKw: 66, engineCodes: ['1Z', 'AHU'] })
  })

  it('fetches articles for an OE number, encoding it, with the vehicle id', async () => {
    const fetchMock = mockFetch(
      Promise.resolve(
        Response.json([
          { supplierId: 4, supplier: 'MANN-FILTER', articleNumber: 'W 940/44', fitsVehicle: true },
        ]),
      ),
    )

    const articles = await fetchArticles('028 115 561 E', 4618)

    expect(lastUrl(fetchMock)).toBe('/api/catalog/articles?oe=028%20115%20561%20E&vehicleId=4618')
    expect(articles[0].fitsVehicle).toBe(true)
  })

  it('omits the vehicle id when none is chosen', async () => {
    const fetchMock = mockFetch(Promise.resolve(Response.json([])))

    await fetchArticles('028115561E')

    expect(lastUrl(fetchMock)).toBe('/api/catalog/articles?oe=028115561E')
  })

  it.each([
    [503, /не налаштовано/i],
    [502, /тимчасово недоступний/i],
    [400, /введені дані/i],
  ])('explains HTTP %i', async (status, pattern) => {
    mockFetch(Promise.resolve(Response.json({ message: 'x' }, { status })))

    await expect(fetchMakes()).rejects.toThrow(CatalogError)
    await expect(fetchMakes()).rejects.toThrow(pattern)
  })

  it('reports a network failure', async () => {
    mockFetch(Promise.reject(new TypeError('fetch failed')))

    await expect(fetchMakes()).rejects.toThrow(/зʼєднатися/i)
  })

  it('rejects a response with an unexpected shape', async () => {
    mockFetch(Promise.resolve(Response.json({ not: 'a list' })))

    await expect(fetchMakes()).rejects.toThrow(CatalogError)
  })
})
