import { ConfigError, loadAppConfig } from './app-config.js';

const BASE = { LLM_API_KEY: 'sk-test-llm-key' };

const CATALOG_ENV = {
  AUTODB_SQL_HOST: 'db.example.com',
  AUTODB_SQL_DATABASE: 'db',
  AUTODB_SQL_USER: 'reader',
  AUTODB_SQL_PASSWORD: 'secret-password',
};

describe('loadAppConfig: catalog database', () => {
  it('leaves the catalog disabled when none of its variables are set', () => {
    expect(loadAppConfig(BASE).catalog).toBeUndefined();
  });

  it('treats empty strings from .env as not set', () => {
    const config = loadAppConfig({
      ...BASE,
      AUTODB_SQL_HOST: '',
      AUTODB_SQL_USER: '',
      AUTODB_SQL_PASSWORD: '',
      AUTODB_SQL_DATABASE: '',
    });

    expect(config.catalog).toBeUndefined();
  });

  it('builds the catalog config with the default MySQL port', () => {
    const config = loadAppConfig({ ...BASE, ...CATALOG_ENV });

    expect(config.catalog).toEqual({
      host: 'db.example.com',
      port: 3306,
      database: 'db',
      user: 'reader',
      password: 'secret-password',
    });
    expect(Object.isFrozen(config.catalog)).toBe(true);
  });

  it('reads an explicit port', () => {
    const config = loadAppConfig({
      ...BASE,
      ...CATALOG_ENV,
      AUTODB_SQL_PORT: '3307',
    });

    expect(config.catalog?.port).toBe(3307);
  });

  it('fails when the catalog is only partly configured, naming the missing variables', () => {
    const attempt = () =>
      loadAppConfig({
        ...BASE,
        AUTODB_SQL_HOST: 'db.example.com',
        AUTODB_SQL_USER: 'reader',
      });

    expect(attempt).toThrow(ConfigError);
    expect(attempt).toThrow(/AUTODB_SQL_PASSWORD/);
    expect(attempt).toThrow(/AUTODB_SQL_DATABASE/);
  });

  it('never puts the database password into an error message', () => {
    try {
      loadAppConfig({ ...BASE, ...CATALOG_ENV, AUTODB_SQL_PORT: 'abc' });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(String(error)).not.toContain('secret-password');
    }
  });
});
