import { registrableDomain, verifyCandidate } from './verifier.js';
import type { SourcePage, VehicleDescription } from './verification.types.js';

const VEHICLE: VehicleDescription = { make: 'Audi', model: 'A4' };
const NUMBER = '06A115561B';

function page(url: string, text: string): SourcePage {
  return { url, text };
}

describe('registrableDomain', () => {
  it.each([
    ['https://www.euspares.co.uk/p/1', 'euspares.co.uk'],
    ['https://shop.autohausaz.com/x', 'autohausaz.com'],
    ['https://parts.audiusa.com/', 'audiusa.com'],
    ['https://pkwteile.de/a', 'pkwteile.de'],
  ])('maps %s to %s', (url, expected) => {
    expect(registrableDomain(url)).toBe(expected);
  });

  it('returns null for an invalid URL', () => {
    expect(registrableDomain('not a url')).toBeNull();
  });
});

describe('verifyCandidate', () => {
  it('confirms a number found with the vehicle on two independent domains', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://www.euspares.co.uk/a', 'Audi A4 oil filter 06A 115 561 B'),
      page('https://parts.audiusa.com/b', 'Genuine Audi A4 filter 06A115561B'),
    ]);

    expect(result.status).toBe('confirmed');
    expect(result.sources.map((source) => source.domain)).toEqual([
      'euspares.co.uk',
      'audiusa.com',
    ]);
  });

  it('counts two pages of the same domain as a single source', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://shop.example.com/a', 'Audi A4 filter 06A115561B'),
      page('https://www.example.com/b', 'Audi A4 filter 06A115561B'),
    ]);

    expect(result.status).toBe('single_source');
  });

  it('is single_source when the number is found but the vehicle is not mentioned', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', 'Universal filter 06A115561B'),
      page('https://b.example.org/b', 'Filter 06A115561B, many cars'),
    ]);

    expect(result.status).toBe('single_source');
    expect(result.sources.every((source) => !source.vehicleMentioned)).toBe(
      true,
    );
  });

  it('is unverified when no page contains the number', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page(
        'https://www.pkwteile.de/a',
        'Audi A4 oil filter, other number 1234567',
      ),
    ]);

    expect(result.status).toBe('unverified');
    expect(result.sources).toEqual([]);
  });

  it('is unverified for an empty page list', () => {
    expect(verifyCandidate(NUMBER, VEHICLE, []).status).toBe('unverified');
  });

  it('rejects a candidate that is too short to be reliable', () => {
    const result = verifyCandidate('A1', VEHICLE, [
      page('https://a.example.com/a', 'Audi A4 A1 filter'),
    ]);

    expect(result.status).toBe('unverified');
  });

  it('matches the vehicle make and model as whole words, case-insensitively', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('https://a.example.com/a', 'audi a4 filter 06A115561B'),
      page('https://b.example.org/b', 'Quattro A40 filter 06A115561B'),
    ]);

    const byDomain = Object.fromEntries(
      result.sources.map((source) => [source.domain, source.vehicleMentioned]),
    );
    expect(byDomain).toEqual({ 'example.com': true, 'example.org': false });
    expect(result.status).toBe('single_source');
  });

  it('ignores pages with invalid URLs', () => {
    const result = verifyCandidate(NUMBER, VEHICLE, [
      page('not a url', 'Audi A4 06A115561B'),
    ]);

    expect(result.status).toBe('unverified');
  });

  it('reports a human-readable reason for each status', () => {
    const unverified = verifyCandidate(NUMBER, VEHICLE, []);
    expect(unverified.reason).toMatch(/не знайдено/i);
  });
});
