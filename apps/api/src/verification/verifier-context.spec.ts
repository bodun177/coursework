import { verifyCandidate } from './verifier.js';
import type { SourcePage, VehicleDescription } from './verification.types.js';

const NUMBER = '028115561E';
const VEHICLE: VehicleDescription = {
  make: 'Audi',
  model: 'A4',
  engine: '1.9 TDI',
};

function page(url: string, text: string): SourcePage {
  return { url, text };
}

describe('verifyCandidate: vehicle must be near the number', () => {
  it('does not count a vehicle mention that is far from the number', () => {
    const farText = `Audi A4 listing. ${'lorem ipsum '.repeat(200)} filter ${NUMBER}`;

    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', farText),
      page('https://b.example.org/b', farText),
    ]);

    expect(result.status).toBe('single_source');
    expect(result.sources.every((source) => !source.vehicleMentioned)).toBe(
      true,
    );
  });

  it('counts a vehicle mention close to the number', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', `Fits Audi A4 (B5) oil filter ${NUMBER}`),
      page('https://b.example.org/b', `${NUMBER} - oil filter for Audi A4`),
    ]);

    expect(result.status).toBe('confirmed');
  });

  it('uses the occurrence that sits next to the vehicle when the number appears twice', () => {
    const text = `Spare ${NUMBER} ${'x '.repeat(500)} Audi A4 1.9 TDI ${NUMBER}`;

    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', text),
    ]);

    expect(result.sources[0].vehicleMentioned).toBe(true);
  });
});

describe('verifyCandidate: engine check', () => {
  it('reports engine support when the engine is named next to the number', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', `Audi A4 1.9 TDI oil filter ${NUMBER}`),
      page('https://b.example.org/b', `Audi A4 1.9 TDI: ${NUMBER}`),
    ]);

    expect(result.status).toBe('confirmed');
    expect(result.engineSupport).toBe(2);
    expect(
      result.sources.every((source) => source.engineMatched === true),
    ).toBe(true);
    expect(result.reason).toMatch(/двигун збігається/i);
  });

  it('says the engine is not confirmed when other engines are named', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', `Audi A4 1.8T filter ${NUMBER}`),
      page('https://b.example.org/b', `Audi A4 2.0 FSI filter ${NUMBER}`),
    ]);

    expect(result.status).toBe('confirmed');
    expect(result.engineSupport).toBe(0);
    expect(
      result.sources.every((source) => source.engineMatched === false),
    ).toBe(true);
    expect(result.reason).toMatch(/двигун не підтверджено/i);
  });

  it('requires every engine word, so "1.9" alone is not enough for "1.9 TDI"', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', `Audi A4 1.9 petrol ${NUMBER}`),
    ]);

    expect(result.sources[0].engineMatched).toBe(false);
  });

  it('accepts the engine written without a space, as in "1.9TDI"', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', `Фильтр масла 1.9TDI Audi A4 ${NUMBER}`),
    ]);

    expect(result.sources[0].engineMatched).toBe(true);
  });

  it('skips the engine check when the vehicle has no engine', () => {
    const result = verifyCandidate(NUMBER, { make: 'Audi', model: 'A4' }, [
      page('https://a.example.com/a', `Audi A4 filter ${NUMBER}`),
      page('https://b.example.org/b', `Audi A4 filter ${NUMBER}`),
    ]);

    expect(result.engineSupport).toBe(0);
    expect(
      result.sources.every((source) => source.engineMatched === null),
    ).toBe(true);
    expect(result.reason).not.toMatch(/двигун/i);
  });
});

describe('verifyCandidate: evidence snippet', () => {
  it('quotes the text around the number with whitespace collapsed', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page(
        'https://a.example.com/a',
        `Oil filter\n\nfor Audi A4   ${NUMBER}  fits 1.9 TDI`,
      ),
    ]);

    expect(result.sources[0].snippet).toContain(
      `Audi A4 ${NUMBER} fits 1.9 TDI`,
    );
    expect(result.sources[0].snippet).not.toMatch(/\n/);
  });

  it('keeps the snippet short on very long pages', () => {
    const long = `${'a '.repeat(2000)}${NUMBER}${' b'.repeat(2000)}`;

    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', long),
    ]);

    expect(result.sources[0].snippet.length).toBeLessThanOrEqual(300);
    expect(result.sources[0].snippet).toContain(NUMBER);
  });
});
