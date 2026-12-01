import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPartImageCache } from '../api/part-image'
import { PartPhoto } from './PartPhoto'

function mockImages(images: string[]) {
  const fetchMock = vi.fn(() => Promise.resolve(Response.json({ images })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('PartPhoto', () => {
  beforeEach(() => {
    clearPartImageCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the first picture found, labelled as approximate', async () => {
    mockImages(['https://img.example.com/a.jpg', 'https://img.example.com/b.jpg'])

    render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)

    const image = await screen.findByRole('img', { name: /Bosch 0 986 494 351/ })
    expect(image).toHaveAttribute('src', 'https://img.example.com/a.jpg')
    expect(image.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/орієнтовне/i))
  })

  it('does not leak the page address to the image host', async () => {
    mockImages(['https://img.example.com/a.jpg'])

    render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)

    expect(await screen.findByRole('img')).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('tries the next picture when one fails to load', async () => {
    mockImages(['https://img.example.com/a.jpg', 'https://img.example.com/b.jpg'])
    render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)

    fireEvent.error(await screen.findByRole('img'))

    await waitFor(() =>
      expect(screen.getByRole('img')).toHaveAttribute('src', 'https://img.example.com/b.jpg'),
    )
  })

  it('shows no picture when every one fails to load', async () => {
    mockImages(['https://img.example.com/a.jpg'])
    render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)

    fireEvent.error(await screen.findByRole('img'))

    await waitFor(() => expect(screen.queryByRole('img')).not.toBeInTheDocument())
  })

  it('shows no picture, and no error, when the search finds none', async () => {
    const fetchMock = mockImages([])

    render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows no picture, and no error, when the request fails', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ message: 'x' }, { status: 502 })))
    vi.stubGlobal('fetch', fetchMock)

    render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not search for a part without a brand', () => {
    const fetchMock = mockImages([])

    render(<PartPhoto brand="  " partNumber="0 986 494 351" />)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  describe('when the browser can tell what is on screen', () => {
    let reveal: () => void = () => {}

    beforeEach(() => {
      class FakeObserver {
        constructor(callback: IntersectionObserverCallback) {
          reveal = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as never)
        }
        observe() {}
        disconnect() {}
        unobserve() {}
        takeRecords() {
          return []
        }
      }
      vi.stubGlobal('IntersectionObserver', FakeObserver)
    })

    it('searches only once the photo scrolls into view', async () => {
      const fetchMock = mockImages(['https://img.example.com/a.jpg'])

      render(<PartPhoto brand="Bosch" partNumber="0 986 494 351" />)
      expect(fetchMock).not.toHaveBeenCalled()

      act(() => reveal())

      expect(await screen.findByRole('img')).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })
})
