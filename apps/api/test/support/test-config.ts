import { loadAppConfig } from '../../src/config/app-config.js';

/** Config with fake keys so e2e tests never depend on the real .env. */
export const TEST_CONFIG = loadAppConfig({
  LLM_API_KEY: 'sk-e2e-fake-key',
  TAVILY_API_KEY: 'tvly-e2e-fake-key',
});
