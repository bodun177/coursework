import { describe, expect, it } from 'vitest'
import type { VehicleSelection } from '../api/catalog'
import { requestFromVehicle } from './from-vehicle'

const SELECTION: VehicleSelection = {
  make: { id: 5, name: 'AUDI' },
  model: { id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' },
  vehicle: {
    id: 4618,
    name: 'AUDI A4 (8D2, B5) 1.9 TDI',
    years: '01.1995 - 11.2000',
    powerKw: 66,
    capacityCcm: 1896,
    fuel: 'Дизель',
    engineCodes: ['1Z', 'AHU'],
  },
}

describe('requestFromVehicle', () => {
  it('builds the agent request from the chosen catalog vehicle', () => {
    expect(requestFromVehicle(SELECTION, '  оливний фільтр ')).toEqual({
      vehicle: {
        make: 'AUDI',
        model: 'A4 (8D2, B5)',
        engine: '1.9 TDI',
        fuel: 'Дизель',
        powerKw: 66,
      },
      part: 'оливний фільтр',
      vehicleId: 4618,
    })
  })

  it('keeps only the capacity and engine type, dropping trims like "quattro"', () => {
    const request = requestFromVehicle(
      {
        ...SELECTION,
        vehicle: { ...SELECTION.vehicle, name: 'AUDI A4 (8D2, B5) 1.9 TDI quattro' },
      },
      'оливний фільтр',
    )

    expect(request?.vehicle.engine).toBe('1.9 TDI')
  })

  it('omits the engine when the name has nothing after the model', () => {
    const request = requestFromVehicle(
      { ...SELECTION, vehicle: { ...SELECTION.vehicle, name: 'AUDI A4 (8D2, B5)' } },
      'оливний фільтр',
    )

    expect(request?.vehicle).not.toHaveProperty('engine')
  })

  it('omits fuel and power when the catalog has none', () => {
    const request = requestFromVehicle(
      { ...SELECTION, vehicle: { id: 1, name: 'AUDI A4 (8D2, B5) 1.9', years: '', engineCodes: [] } },
      'оливний фільтр',
    )

    expect(request?.vehicle).toEqual({ make: 'AUDI', model: 'A4 (8D2, B5)', engine: '1.9' })
  })

  it('returns null when the part text is too short', () => {
    expect(requestFromVehicle(SELECTION, 'a')).toBeNull()
    expect(requestFromVehicle(SELECTION, '   ')).toBeNull()
  })
})
