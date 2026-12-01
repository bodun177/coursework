import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VehiclePicker } from './VehiclePicker'

const MAKES = [
  { id: 5, name: 'AUDI' },
  { id: 16, name: 'BMW' },
]
const MODELS = [{ id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' }]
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
  if (url === '/api/catalog/models?makeId=5') return Response.json(MODELS)
  if (url === '/api/catalog/vehicles?modelId=253') return Response.json(VEHICLES)
  return Response.json({ message: 'not found' }, { status: 404 })
}

function mockCatalog(handler: (url: string) => Response = route) {
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(handler(url))))
}

async function chooseAudiA4(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(await screen.findByLabelText('Марка авто'), 'AUDI')
  await user.selectOptions(await screen.findByLabelText('Модель авто'), String(MODELS[0].id))
}

describe('VehiclePicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads the makes when it appears', async () => {
    mockCatalog()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    expect(await screen.findByRole('option', { name: 'AUDI' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'BMW' })).toBeInTheDocument()
  })

  it('loads models after a make is chosen and vehicles after a model', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await chooseAudiA4(user)

    expect(await screen.findByRole('radio', { name: /1\.9 TDI/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /1\.6/ })).toBeInTheDocument()
  })

  it('shows the registration-document attributes of each modification', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)

    await chooseAudiA4(user)

    const radio = await screen.findByRole('radio', { name: /1\.9 TDI/ })
    const label = radio.closest('label')
    expect(label).toHaveTextContent('66 кВт')
    expect(label).toHaveTextContent('1896 см³')
    expect(label).toHaveTextContent('Дизель')
    expect(label).toHaveTextContent('1Z, AHU')
    expect(label).toHaveTextContent('01.1995 - 11.2000')
  })

  it('reports the chosen vehicle with its make and model', async () => {
    mockCatalog()
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={onSelect} onUnavailable={() => {}} />)

    await chooseAudiA4(user)
    await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))

    expect(onSelect).toHaveBeenLastCalledWith({
      make: MAKES[0],
      model: MODELS[0],
      vehicle: VEHICLES[0],
    })
  })

  it('narrows the modifications with the filter', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)
    await chooseAudiA4(user)
    await screen.findByRole('radio', { name: /1\.9 TDI/ })

    await user.type(screen.getByLabelText('Фільтр модифікацій'), '74')

    expect(screen.queryByRole('radio', { name: /1\.9 TDI/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /1\.6/ })).toBeInTheDocument()
  })

  it('says so when the filter matches nothing', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={() => {}} />)
    await chooseAudiA4(user)
    await screen.findByRole('radio', { name: /1\.9 TDI/ })

    await user.type(screen.getByLabelText('Фільтр модифікацій'), 'zzz')

    expect(screen.getByText(/Нічого не підійшло під фільтр/)).toBeInTheDocument()
  })

  it('clears the selection when the make changes', async () => {
    mockCatalog()
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<VehiclePicker onSelect={onSelect} onUnavailable={() => {}} />)
    await chooseAudiA4(user)
    await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))

    await user.selectOptions(screen.getByLabelText('Марка авто'), 'BMW')

    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('shows an error and tells the parent when the catalog is unavailable', async () => {
    mockCatalog(() => Response.json({ message: 'x' }, { status: 503 }))
    const onUnavailable = vi.fn()
    render(<VehiclePicker onSelect={() => {}} onUnavailable={onUnavailable} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/не налаштовано/i)
    expect(onUnavailable).toHaveBeenCalled()
  })
})
