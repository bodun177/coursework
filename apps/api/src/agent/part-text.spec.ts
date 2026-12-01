import { matchesStems, toSearchStems } from './part-text.js';

describe('toSearchStems and matchesStems', () => {
  it('matches a Ukrainian part name against the Russian catalog name', () => {
    const stems = toSearchStems('оливний фільтр');

    expect(matchesStems('Масляный фильтр', stems)).toBe(true);
    expect(matchesStems('Воздушный фильтр', stems)).toBe(false);
  });

  it('matches brake pads typed in Ukrainian', () => {
    const stems = toSearchStems('гальмівні колодки');

    expect(matchesStems('Тормозные колодки', stems)).toBe(true);
    expect(matchesStems('Тормозной диск', stems)).toBe(false);
  });

  it('ignores letter case and ending differences', () => {
    expect(matchesStems('Свеча зажигания', toSearchStems('СВІЧКИ'))).toBe(true);
    expect(
      matchesStems('Топливный фильтр', toSearchStems('паливний фільтр')),
    ).toBe(true);
  });

  it('needs every typed word to be present', () => {
    expect(
      matchesStems('Масляный фильтр', toSearchStems('масляный насос')),
    ).toBe(false);
  });

  it('yields no stems for blank text', () => {
    expect(toSearchStems('   ')).toEqual([]);
  });
});
