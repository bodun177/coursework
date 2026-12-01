import { describe, expect, it } from 'vitest'
import { buildLookupRequest, EMPTY_FORM, type FormValues } from './build-request'

function values(overrides: Partial<FormValues>): FormValues {
  return { ...EMPTY_FORM, make: 'Audi', model: 'A4', part: 'оливний фільтр', ...overrides }
}

describe('buildLookupRequest', () => {
  it('builds a request from the required fields only', () => {
    expect(buildLookupRequest(values({}))).toEqual({
      vehicle: { make: 'Audi', model: 'A4' },
      part: 'оливний фільтр',
    })
  })

  it('trims text and converts numbers', () => {
    const request = buildLookupRequest(
      values({
        make: '  Audi ',
        year: '1996',
        engine: ' 1.9 TDI ',
        fuel: 'дизель',
        powerKw: '66',
      }),
    )

    expect(request).toEqual({
      vehicle: {
        make: 'Audi',
        model: 'A4',
        year: 1996,
        engine: '1.9 TDI',
        fuel: 'дизель',
        powerKw: 66,
      },
      part: 'оливний фільтр',
    })
  })

  it('drops empty and non-numeric optional fields', () => {
    const request = buildLookupRequest(values({ year: 'abc', powerKw: '', engine: '   ' }))

    expect(request?.vehicle).toEqual({ make: 'Audi', model: 'A4' })
  })

  it.each([
    ['make', { make: '  ' }],
    ['model', { model: '' }],
    ['part', { part: 'a' }],
  ])('returns null when %s is missing', (_field, override) => {
    expect(buildLookupRequest(values(override))).toBeNull()
  })
})
