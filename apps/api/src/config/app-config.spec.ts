import { ConfigError, loadAppConfig } from './app-config.js';

const FAKE_LLM_KEY = 'sk-test-llm-key';
const FAKE_TAVILY_KEY = 'tvly-test-key';

function validEnv(overrides: Record<string, string | undefined> = {}) {
  return { LLM_API_KEY: FAKE_LLM_KEY, ...overrides };
}

describe('loadAppConfig', () => {
  it('applies defaults when only the required key is set', () => {
    const config = loadAppConfig(validEnv());

    expect(config).toEqual({
      port: 3000,
      llm: {
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        apiKey: FAKE_LLM_KEY,
      },
      search: { provider: 'tavily', tavilyApiKey: undefined },
    });
  });

  it('reads explicit values from the environment', () => {
    const config = loadAppConfig(
      validEnv({
        PORT: '8080',
        LLM_BASE_URL: 'https://llm.example.com/v1',
        LLM_MODEL: 'other-model',
        TAVILY_API_KEY: FAKE_TAVILY_KEY,
      }),
    );

    expect(config.port).toBe(8080);
    expect(config.llm.baseUrl).toBe('https://llm.example.com/v1');
    expect(config.llm.model).toBe('other-model');
    expect(config.search.tavilyApiKey).toBe(FAKE_TAVILY_KEY);
  });

  it('treats empty strings from .env as unset', () => {
    const config = loadAppConfig(
      validEnv({ TAVILY_API_KEY: '', LLM_MODEL: '' }),
    );

    expect(config.search.tavilyApiKey).toBeUndefined();
    expect(config.llm.model).toBe('deepseek-flash');
  });

  it('fails fast when the LLM key is missing', () => {
    expect(() => loadAppConfig({})).toThrow(ConfigError);
    expect(() => loadAppConfig({})).toThrow(/LLM_API_KEY/);
  });

  it('rejects an invalid port and base URL', () => {
    expect(() => loadAppConfig(validEnv({ PORT: 'abc' }))).toThrow(/PORT/);
    expect(() =>
      loadAppConfig(validEnv({ LLM_BASE_URL: 'not a url' })),
    ).toThrow(/LLM_BASE_URL/);
  });

  it('never puts secret values into the error message', () => {
    const secret = 'sk-super-secret';
    try {
      loadAppConfig({ LLM_API_KEY: secret, PORT: 'abc' });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });

  it('returns a frozen config object', () => {
    const config = loadAppConfig(validEnv());

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.llm)).toBe(true);
    expect(Object.isFrozen(config.search)).toBe(true);
  });
});
