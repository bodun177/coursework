import { describe, expect, it } from 'vitest'
import { matchesStems, toSearchStems } from './search-text'

describe('toSearchStems', () => {
  it.each([
    ['оливний фільтр', ['масл', 'фильт']],
    ['гальмівні колодки', ['тормоз', 'колодк']],
    ['повітряний фільтр', ['воздуш', 'фильт']],
    ['паливний фільтр', ['топлив', 'фильт']],
    ['ремінь ГРМ', ['ремен', 'грм']],
    ['Масляный фильтр', ['масл', 'фильт']],
  ])('turns %s into catalog stems', (query, expected) => {
    expect(toSearchStems(query)).toEqual(expected)
  })

  it('ignores extra whitespace and returns nothing for an empty query', () => {
    expect(toSearchStems('  оливний   фільтр ')).toEqual(['масл', 'фильт'])
    expect(toSearchStems('   ')).toEqual([])
  })
})

describe('matchesStems', () => {
  it('matches when every stem appears in the text, ignoring case', () => {
    expect(matchesStems('Масляный фильтр', ['масл', 'фильт'])).toBe(true)
    expect(matchesStems('Тормозные колодки', ['масл', 'фильт'])).toBe(false)
  })

  it('matches everything when there are no stems', () => {
    expect(matchesStems('Любая деталь', [])).toBe(true)
  })
})
