import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VehiclePicker } from './VehiclePicker'

const MAKES = [
  { id: 5, name: 'AUDI' },
  { id: 111, name: 'TOYOTA' },
  { id: 3137, name: 'TOYOTA (FAW)' },
]

const A4_B5 = { id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' }
const A4_AVANT = { id: 3485, name: 'A4 Avant (8D5, B5)', years: '11.1994 - 09.2001' }
const A4_B6 = { id: 4731, name: 'A4 (8E2, B6)', years: '11.2000 - 12.2004' }
const COROLLA = { id: 4851, name: 'COROLLA (_E12_)', years: '01.2001 - 12.2007' }

const VEHICLES = [
  {
    id: 4618,
    name: 'AUDI A4 (8D2, B5) 1.9 TDI',
    years: '01.1995 - 11.2000',
    powerKw: 66,
    capacityCcm: 1896,
    fuel: 'Дизель',
    engineCodes: ['1Z', 'AHU'],
  },
  {
    id: 4613,
    name: 'AUDI A4 (8D2, B5) 1.6',
    years: '11.1994 - 10.2000',
    powerKw: 74,
    capacityCcm: 1595,
    fuel: 'бензин',
    engineCodes: ['ADP'],
  },
]

function route(url: string): Response {
  if (url === '/api/catalog/makes') return Response.json(MAKES)
  if (url === '/api/catalog/models?makeId=5') return Response.json([A4_B5, A4_AVANT, A4_B6])
  if (url === '/api/catalog/models?makeId=111') return Response.json([COROLLA])
  if (url === '/api/catalog/models?makeId=3137') return Response.json([{ ...COROLLA, id: 9999 }])
  if (url === '/api/catalog/vehicles?modelId=253') return Response.json(VEHICLES)
  return Response.json({ message: 'not found' }, { status: 404 })
}

function mockCatalog(handler: (url: string) => Response = route) {
  const fetchMock = vi.fn((url: string) => Promise.resolve(handler(url)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

type User = ReturnType<typeof userEvent.setup>

/** The make and model fields are text inputs with suggestions: the seller types the name. */
async function typeMake(user: User, text: string) {
  const field = await screen.findByLabelText('Марка авто')
  await user.clear(field)
  await user.type(field, text)
}

async function typeModel(user: User, text: string) {
  const field = await screen.findByLabelText('Модель авто')
  await user.clear(field)
  await user.type(field, text)
}

async function chooseAudiA4Generation(user: User) {
  await typeMake(user, 'AUDI')
  await typeModel(user, 'A4')
  await user.click(await screen.findByRole('button', { name: /8D2, B5/ }))
}

function suggestionNames(): string[] {
  return screen.getAllByRole('option', { hidden: true }).map((option) => option.getAttribute('value') ?? '')
}

describe('VehiclePicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists one entry per brand, not one per regional variant', async () => {
    mockCatalog()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await screen.findByLabelText('Марка авто')
    await waitFor(() => expect(suggestionNames()).toEqual(['AUDI', 'TOYOTA']))
  })

  it('lists one model per family, whatever its generations and bodies', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await typeMake(user, 'AUDI')

    await screen.findByLabelText('Модель авто')
    await waitFor(() => expect(suggestionNames()).toEqual(['AUDI', 'TOYOTA', 'A4']))
  })

  it('accepts a typed make in any letter case', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await typeMake(user, 'audi')

    expect(await screen.findByLabelText('Модель авто')).toBeInTheDocument()
  })

  it('waits for the whole name before choosing, and says when no make matches', async () => {
    const fetchMock = mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await typeMake(user, 'Aud')

    expect(screen.queryByLabelText('Модель авто')).not.toBeInTheDocument()
    expect(screen.getByText(/Такої марки немає в каталозі/)).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/models'))).toBe(false)
  })

  it('forgets the models and the selection when the typed make is erased', async () => {
    mockCatalog()
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={onSelect} onUnavailable={() => {}} />)
    await chooseAudiA4Generation(user)
    await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))

    await user.clear(screen.getByLabelText('Марка авто'))

    expect(onSelect).toHaveBeenLastCalledWith(null)
    expect(screen.queryByLabelText('Модель авто')).not.toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('loads the models of every regional variant of the chosen brand', async () => {
    const fetchMock = mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await typeMake(user, 'TOYOTA')
    await screen.findByLabelText('Модель авто')

    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls).toContain('/api/catalog/models?makeId=111')
    expect(urls).toContain('/api/catalog/models?makeId=3137')
  })

  it('offers the generations of the chosen model as buttons, newest first', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)
    await typeMake(user, 'AUDI')
    await typeModel(user, 'A4')

    const buttons = await screen.findAllByRole('button', { name: /B[56]/ })

    expect(buttons.map((button) => button.textContent)).toEqual([
      expect.stringContaining('8E2, B6'),
      expect.stringContaining('8D2, B5'),
      expect.stringContaining('Avant'),
    ])
  })

  it('loads the modifications only after a generation is chosen', async () => {
    const fetchMock = mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)
    await typeMake(user, 'AUDI')
    await typeModel(user, 'A4')
    await screen.findByRole('button', { name: /8D2, B5/ })
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/vehicles'))).toBe(false)

    await user.click(screen.getByRole('button', { name: /8D2, B5/ }))

    expect(await screen.findByRole('radio', { name: /1\.9 TDI/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /1\.6/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /8D2, B5/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the registration-document attributes of each modification', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await chooseAudiA4Generation(user)

    const label = (await screen.findByRole('radio', { name: /1\.9 TDI/ })).closest('label')
    expect(label).toHaveTextContent('66 кВт')
    expect(label).toHaveTextContent('1896 см³')
    expect(label).toHaveTextContent('Дизель')
    expect(label).toHaveTextContent('1Z, AHU')
    expect(label).toHaveTextContent('01.1995 - 11.2000')
  })

  it('reports the chosen vehicle with its real make and model', async () => {
    mockCatalog()
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={onSelect} onUnavailable={() => {}} />)

    await chooseAudiA4Generation(user)
    await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))

    expect(onSelect).toHaveBeenLastCalledWith({
      make: MAKES[0],
      model: A4_B5,
      vehicle: VEHICLES[0],
    })
  })

  it('narrows the modifications with the filter', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)
    await chooseAudiA4Generation(user)
    await screen.findByRole('radio', { name: /1\.9 TDI/ })

    await user.type(screen.getByLabelText('Фільтр модифікацій'), '74')

    expect(screen.queryByRole('radio', { name: /1\.9 TDI/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /1\.6/ })).toBeInTheDocument()
  })

  it('says so when the filter matches nothing', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)
    await chooseAudiA4Generation(user)
    await screen.findByRole('radio', { name: /1\.9 TDI/ })

    await user.type(screen.getByLabelText('Фільтр модифікацій'), 'zzz')

    expect(screen.getByText(/Нічого не підійшло під фільтр/)).toBeInTheDocument()
  })

  it('clears the selection when the make, the model or the generation changes', async () => {
    mockCatalog()
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={onSelect} onUnavailable={() => {}} />)
    await chooseAudiA4Generation(user)

    await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))
    await user.click(screen.getByRole('button', { name: /8E2, B6/ }))
    expect(onSelect).toHaveBeenLastCalledWith(null)

    await user.click(screen.getByRole('button', { name: /8D2, B5/ }))
    await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))
    await typeMake(user, 'TOYOTA')
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('finds Volkswagen, which the catalog calls VW, when its full name is typed', async () => {
    const fetchMock = mockCatalog((url) => {
      if (url === '/api/catalog/makes') return Response.json([{ id: 121, name: 'VW' }])
      if (url === '/api/catalog/models?makeId=121') {
        return Response.json([{ id: 9, name: 'GOLF IV (1J1)', years: '08.1997 - 06.2005' }])
      }
      return Response.json({ message: 'not found' }, { status: 404 })
    })
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await typeMake(user, 'Volkswagen')
    await typeModel(user, 'golf')

    expect(await screen.findByRole('button', { name: /IV/ })).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain('/api/catalog/models?makeId=121')
  })

  it('shows an error and tells the parent when the catalog is unavailable', async () => {
    mockCatalog(() => Response.json({ message: 'x' }, { status: 503 }))
    const onUnavailable = vi.fn()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={onUnavailable} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/не налаштовано/i)
    expect(onUnavailable).toHaveBeenCalled()
  })
})
