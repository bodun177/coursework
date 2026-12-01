import { describe, expect, it } from 'vitest'
import { groupModels, mergeMakes, parseModelName } from './catalog-groups'

describe('mergeMakes', () => {
  it('merges regional variants of a brand into one entry', () => {
    const brands = mergeMakes([
      { id: 3137, name: 'TOYOTA (FAW)' },
      { id: 111, name: 'TOYOTA' },
      { id: 5, name: 'AUDI' },
      { id: 3130, name: 'TOYOTA (GAC)' },
    ])

    expect(brands.map((brand) => brand.name)).toEqual(['AUDI', 'TOYOTA'])
    expect(brands[1].makes.map((make) => make.id)).toEqual([111, 3137, 3130])
  })

  it('keeps a brand that only exists as a regional variant', () => {
    const brands = mergeMakes([
      { id: 1, name: 'HAIMA (FAW)' },
      { id: 2, name: 'HAIMA (ZHENGZHOU)' },
    ])

    expect(brands).toHaveLength(1)
    expect(brands[0].name).toBe('HAIMA')
    expect(brands[0].makes).toHaveLength(2)
  })

  it('gives every brand a stable key', () => {
    const [brand] = mergeMakes([{ id: 1, name: 'Citroën (DF-PSA)' }])

    expect(brand.key).toBe(brand.name.toUpperCase())
  })
})

describe('parseModelName', () => {
  it.each([
    ['A4 (8D2, B5)', { family: 'A4', code: '8D2, B5' }],
    ['A4 Avant (8W5, B9)', { family: 'A4', body: 'Avant', code: '8W5, B9' }],
    ['GOLF IV (1J1)', { family: 'GOLF', roman: 'IV', code: '1J1' }],
    ['GOLF IV Variant (1J5)', { family: 'GOLF', roman: 'IV', body: 'Variant', code: '1J5' }],
    ['CAMRY седан (_V3_)', { family: 'CAMRY', body: 'седан', code: 'V3' }],
    ['CAMRY Station Wagon (_V1_)', { family: 'CAMRY', body: 'Station Wagon', code: 'V1' }],
    ['CAMRY (_V7_, _VA7_, _VH7_)', { family: 'CAMRY', code: 'V7, VA7, VH7' }],
    ['LOGAN I универсал (KS_)', { family: 'LOGAN', roman: 'I', body: 'универсал', code: 'KS' }],
    ['3 (E46)', { family: '3', code: 'E46' }],
    ['COROLLA', { family: 'COROLLA' }],
  ])('splits %s into family, generation and body', (name, expected) => {
    expect(parseModelName(name)).toEqual(expected)
  })

  it('keeps the whole name when removing generation words would leave nothing', () => {
    expect(parseModelName('X')).toEqual({ family: 'X' })
    expect(parseModelName('Avant')).toEqual({ family: 'Avant' })
  })
})

describe('groupModels', () => {
  const TOYOTA = { id: 111, name: 'TOYOTA' }
  const FAW = { id: 3137, name: 'TOYOTA (FAW)' }

  it('lists one family per model name, however many generations and bodies it has', () => {
    const families = groupModels([
      { make: TOYOTA, model: { id: 1, name: 'COROLLA (_E10_)', years: '06.1991 - 11.1999' } },
      { make: TOYOTA, model: { id: 2, name: 'COROLLA (_E11_)', years: '04.1997 - 06.2002' } },
      { make: TOYOTA, model: { id: 3, name: 'COROLLA Combi (_E11_)', years: '04.1997 - 06.2002' } },
      { make: TOYOTA, model: { id: 4, name: 'CAMRY седан (_V3_)', years: '08.2001 - 11.2006' } },
    ])

    expect(families.map((family) => family.name)).toEqual(['CAMRY', 'COROLLA'])
    expect(families[1].generations).toHaveLength(3)
  })

  it('orders generations from the newest to the oldest', () => {
    const [family] = groupModels([
      { make: TOYOTA, model: { id: 1, name: 'COROLLA (_E10_)', years: '06.1991 - 11.1999' } },
      { make: TOYOTA, model: { id: 2, name: 'COROLLA (_E12_)', years: '01.2001 - 12.2007' } },
      { make: TOYOTA, model: { id: 3, name: 'COROLLA (_E11_)', years: '04.1997 - 06.2002' } },
    ])

    expect(family.generations.map((generation) => generation.model.id)).toEqual([2, 3, 1])
  })

  it('labels a generation with its code, body and years', () => {
    const [family] = groupModels([
      { make: TOYOTA, model: { id: 4, name: 'CAMRY седан (_V3_)', years: '08.2001 - 11.2006' } },
    ])

    expect(family.generations[0].label).toBe('V3 · седан · 08.2001 – 11.2006')
  })

  it('writes an open-ended period as "from"', () => {
    const [family] = groupModels([
      { make: TOYOTA, model: { id: 5, name: 'CAMRY (_V7_)', years: '06.2017 - ' } },
    ])

    expect(family.generations[0].label).toBe('V7 · з 06.2017')
  })

  it('still labels a generation that has no code and no years', () => {
    const [family] = groupModels([
      { make: TOYOTA, model: { id: 6, name: 'COROLLA', years: ' - ' } },
    ])

    expect(family.generations[0].label).toBe('Без позначення')
  })

  it('tells identical generations of regional variants apart by their make', () => {
    const [family] = groupModels([
      { make: TOYOTA, model: { id: 7, name: 'CAMRY (_V7_)', years: '06.2017 - ' } },
      { make: FAW, model: { id: 8, name: 'CAMRY (_V7_)', years: '06.2017 - ' } },
    ])

    const labels = family.generations.map((generation) => generation.label)
    expect(new Set(labels).size).toBe(2)
    expect(labels.some((label) => label.includes('TOYOTA (FAW)'))).toBe(true)
  })

  it('merges families whose names differ only in letter case', () => {
    const families = groupModels([
      { make: TOYOTA, model: { id: 1, name: 'Corolla (_E10_)', years: '' } },
      { make: TOYOTA, model: { id: 2, name: 'COROLLA (_E11_)', years: '' } },
    ])

    expect(families).toHaveLength(1)
  })
})
