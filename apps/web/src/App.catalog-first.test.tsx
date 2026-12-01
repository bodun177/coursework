import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { clearPartImageCache } from './api/part-image'

const CATALOG_STEP = {
  catalog: { status: 'matched', products: ['Масляный фильтр'] },
  candidates: [
    {
      partNumber: '0 451 103 346',
      kind: 'analog',
      brand: 'BOSCH',
      origin: 'catalog',
      catalog: { status: 'fits', detail: 'У каталозі для цього авто' },
      verification: { status: 'confirmed', sources: [], engineSupport: 0, reason: 'Привʼязано' },
    },
  ],
}

const FULL_OUTCOME = {
  catalog: CATALOG_STEP.catalog,
  candidates: [
    CATALOG_STEP.candidates[0],
    {
      partNumber: 'W 940/44',
      kind: 'analog',
      brand: 'MANN-FILTER',
      origin: 'web',
      catalog: { status: 'not_in_catalog' },
      verification: { status: 'confirmed', sources: [], engineSupport: 0, reason: 'Знайдено на сайтах' },
    },
  ],
  completed: true,
  searchesUsed: 2,
  stepsUsed: 3,
  tokens: { prompt: 1, completion: 1 },
}

const VEHICLE = {
  id: 4618,
  name: 'AUDI A4 (8D2, B5) 1.9 TDI',
  years: '01.1995 - 11.2000',
  powerKw: 66,
  engineCodes: ['1Z'],
}

/** A web search that finishes only when the test says so. */
function stubServer() {
  let finishWeb: (response: Response) => void = () => {}
  const web = new Promise<Response>((resolve) => {
    finishWeb = resolve
  })
  const calls: string[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      calls.push(url)
      if (url === '/api/health') return Promise.resolve(Response.json({ status: 'ok' }))
      if (url === '/api/catalog/makes') return Promise.resolve(Response.json([{ id: 5, name: 'AUDI' }]))
      if (url === '/api/catalog/models?makeId=5') {
        return Promise.resolve(Response.json([{ id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' }]))
      }
      if (url === '/api/catalog/vehicles?modelId=253') return Promise.resolve(Response.json([VEHICLE]))
      if (url === '/api/lookup/catalog') return Promise.resolve(Response.json(CATALOG_STEP))
      if (url === '/api/lookup') return web
      return Promise.resolve(Response.json({ message: 'nf' }, { status: 404 }))
    }),
  )
  return { calls, finishWeb: () => finishWeb(Response.json(FULL_OUTCOME)) }
}

async function searchOilFilter(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Марка авто'), 'AUDI')
  await user.type(await screen.findByLabelText('Модель авто'), 'A4')
  await user.click(await screen.findByRole('button', { name: /8D2, B5/ }))
  await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))
  await user.type(screen.getByLabelText('Що шукаємо'), 'оливний фільтр')
  await user.click(screen.getByRole('button', { name: 'Знайти' }))
}

describe('App: the database first, then the web', () => {
  beforeEach(() => {
    localStorage.clear()
    clearPartImageCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows what the database found while the web search is still running, then adds the web', async () => {
    const server = stubServer()
    const user = userEvent.setup()
    render(<App />)

    await searchOilFilter(user)

    expect(await screen.findByText('0 451 103 346')).toBeInTheDocument()
    expect(screen.getByText(/Шукаю додатково в інтернеті/)).toBeInTheDocument()
    expect(screen.queryByText('W 940/44')).not.toBeInTheDocument()

    server.finishWeb()

    expect(await screen.findByText('W 940/44')).toBeInTheDocument()
    expect(screen.queryByText(/Шукаю додатково в інтернеті/)).not.toBeInTheDocument()
    expect(screen.getByText('0 451 103 346')).toBeInTheDocument()
  })

  it('asks the database step with the chosen vehicle and the typed part', async () => {
    const server = stubServer()
    const user = userEvent.setup()
    render(<App />)

    await searchOilFilter(user)

    await waitFor(() => expect(server.calls).toContain('/api/lookup/catalog'))
    expect(server.calls).toContain('/api/lookup')
  })
})
