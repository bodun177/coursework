import { describe, expect, it } from 'vitest'
import { groupModels, matchBrand, matchFamily, mergeMakes } from './catalog-groups'

const BRANDS = mergeMakes([
  { id: 5, name: 'AUDI' },
  { id: 121, name: 'VW' },
  { id: 2859, name: 'VW (FAW)' },
  { id: 111, name: 'TOYOTA' },
  { id: 50, name: 'LAND ROVER' },
])

const FAMILIES = groupModels([
  { make: { id: 111, name: 'TOYOTA' }, model: { id: 1, name: '4 RUNNER (_N28_)', years: '03.2009 - ' } },
  { make: { id: 111, name: 'TOYOTA' }, model: { id: 2, name: 'LAND CRUISER PRADO (_J15_)', years: '' } },
  { make: { id: 5, name: 'AUDI' }, model: { id: 3, name: 'A4 (8D2, B5)', years: '' } },
])

describe('matchBrand', () => {
  it('matches the catalog name in any letter case', () => {
    expect(matchBrand(BRANDS, 'audi')?.name).toBe('AUDI')
  })

  it('matches Volkswagen, which TecDoc calls VW, in Latin and in Cyrillic', () => {
    expect(matchBrand(BRANDS, 'Volkswagen')?.name).toBe('VW')
    expect(matchBrand(BRANDS, 'фольксваген')?.name).toBe('VW')
  })

  it('still matches VW itself, and folds its regional variants into one brand', () => {
    expect(matchBrand(BRANDS, 'vw')?.makes.map((make) => make.id)).toEqual([121, 2859])
  })

  it('ignores spaces and punctuation', () => {
    expect(matchBrand(BRANDS, 'landrover')?.name).toBe('LAND ROVER')
    expect(matchBrand(BRANDS, ' Land-Rover ')?.name).toBe('LAND ROVER')
  })

  it('does not guess from a half-typed name', () => {
    expect(matchBrand(BRANDS, 'Volks')).toBeUndefined()
    expect(matchBrand(BRANDS, 'Aud')).toBeUndefined()
  })

  it('matches nothing for empty text', () => {
    expect(matchBrand(BRANDS, '   ')).toBeUndefined()
  })
})

describe('matchFamily', () => {
  it('matches a model typed without the space the catalog uses', () => {
    expect(matchFamily(FAMILIES, '4runner')?.name).toBe('4 RUNNER')
    expect(matchFamily(FAMILIES, '4 Runner')?.name).toBe('4 RUNNER')
  })

  it('matches a model in any letter case', () => {
    expect(matchFamily(FAMILIES, 'a4')?.name).toBe('A4')
    expect(matchFamily(FAMILIES, 'land cruiser prado')?.name).toBe('LAND CRUISER PRADO')
  })

  it('does not guess from a half-typed name', () => {
    expect(matchFamily(FAMILIES, 'land cruiser')).toBeUndefined()
  })
})
