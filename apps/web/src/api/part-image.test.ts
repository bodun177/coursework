import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPartImageCache, fetchPartImages } from './part-image'

function mockFetch(handler: (url: string) => Response) {
  const fetchMock = vi.fn((url: string) => Promise.resolve(handler(url)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('fetchPartImages', () => {
  beforeEach(() => {
    clearPartImageCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks the server for the brand and number, encoded', async () => {
    const fetchMock = mockFetch(() => Response.json({ images: ['https://img.example.com/a.jpg'] }))

    const images = await fetchPartImages('Bosch', '0 986 494 351')

    expect(images).toEqual(['https://img.example.com/a.jpg'])
    expect(fetchMock.mock.calls[0][0]).toBe('/api/part-image?brand=Bosch&number=0%20986%20494%20351')
  })

  it('drops addresses that are not plain http(s)', async () => {
    mockFetch(() =>
      Response.json({
        images: ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'https://img.example.com/a.jpg'],
      }),
    )

    expect(await fetchPartImages('Bosch', '0 986 494 351')).toEqual(['https://img.example.com/a.jpg'])
  })

  it('asks only once for the same part, whatever the letter case or spacing', async () => {
    const fetchMock = mockFetch(() => Response.json({ images: ['https://img.example.com/a.jpg'] }))

    await fetchPartImages('Bosch', '0 986 494 351')
    await fetchPartImages(' BOSCH ', '0986494351')

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shares one request between simultaneous calls', async () => {
    const fetchMock = mockFetch(() => Response.json({ images: [] }))

    await Promise.all([fetchPartImages('Bosch', 'F 026 407 006'), fetchPartImages('Bosch', 'F 026 407 006')])

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails on a server error, and the next call tries again', async () => {
    let status = 502
    const fetchMock = mockFetch(() =>
      status === 200
        ? Response.json({ images: ['https://img.example.com/a.jpg'] })
        : Response.json({ message: 'x' }, { status }),
    )

    await expect(fetchPartImages('Bosch', 'F 026 407 006')).rejects.toThrow()
    status = 200

    expect(await fetchPartImages('Bosch', 'F 026 407 006')).toEqual(['https://img.example.com/a.jpg'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fails on a response in an unknown format', async () => {
    mockFetch(() => Response.json({ pictures: 'nope' }))

    await expect(fetchPartImages('Bosch', 'F 026 407 006')).rejects.toThrow()
  })
})
