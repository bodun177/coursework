import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPartImageCache } from '../api/part-image'
import { STORAGE_KEY } from '../settings/settings'
import { SettingsProvider } from '../settings/SettingsContext'
import { PartPhoto } from './PartPhoto'

function mockImages() {
  const fetchMock = vi.fn(() =>
    Promise.resolve(Response.json({ images: ['https://img.example.com/a.jpg'] })),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('PartPhoto and the photo setting', () => {
  beforeEach(() => {
    localStorage.clear()
    clearPartImageCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('searches for and shows the photo while the setting is on', async () => {
    mockImages()

    render(
      <SettingsProvider>
        <PartPhoto brand="Bosch" partNumber="0 986 494 351" />
      </SettingsProvider>,
    )

    expect(await screen.findByRole('img')).toBeInTheDocument()
  })

  it('makes no search and leaves no frame when the setting is off', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ showPhotos: false }))
    const fetchMock = mockImages()

    const { container } = render(
      <SettingsProvider>
        <PartPhoto brand="Bosch" partNumber="0 986 494 351" />
      </SettingsProvider>,
    )

    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
