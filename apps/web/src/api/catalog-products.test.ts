import { afterEach, describe, expect, it, vi } from 'vitest'
import { CatalogError, fetchParts, fetchProducts } from './catalog'

function mockFetch(response: Promise<Response>) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('catalog product api', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetches the products of a vehicle', async () => {
    const fetchMock = mockFetch(
      Promise.resolve(
        Response.json([{ id: 7, name: 'Масляный фильтр', group: 'Смазывание', articleCount: 40 }]),
      ),
    )

    const products = await fetchProducts(4618)

    expect(fetchMock.mock.calls[0][0]).toBe('/api/catalog/products?vehicleId=4618')
    expect(products[0]).toEqual({
      id: 7,
      name: 'Масляный фильтр',
      group: 'Смазывание',
      articleCount: 40,
    })
  })

  it('fetches the parts of a product for a vehicle', async () => {
    const fetchMock = mockFetch(
      Promise.resolve(
        Response.json([
          { supplierId: 30, supplier: 'BOSCH', articleNumber: '0 451 103 346', oeNumbers: ['028 115 561 E'] },
        ]),
      ),
    )

    const parts = await fetchParts(4618, 7)

    expect(fetchMock.mock.calls[0][0]).toBe('/api/catalog/parts?vehicleId=4618&productId=7')
    expect(parts[0].oeNumbers).toEqual(['028 115 561 E'])
  })

  it('explains a catalog failure', async () => {
    mockFetch(Promise.resolve(Response.json({ message: 'x' }, { status: 502 })))

    await expect(fetchProducts(1)).rejects.toThrow(CatalogError)
    await expect(fetchParts(1, 2)).rejects.toThrow(/тимчасово недоступний/i)
  })

  it('rejects a response with an unexpected shape', async () => {
    mockFetch(Promise.resolve(Response.json([{ id: 'x' }])))

    await expect(fetchProducts(1)).rejects.toThrow(CatalogError)
  })
})
