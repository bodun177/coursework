import { createContext, useContext } from 'react'
import { DEFAULT_SETTINGS, type Settings } from './settings'

export interface SettingsValue {
  readonly settings: Settings
  readonly update: (patch: Partial<Settings>) => void
  readonly reset: () => void
}

/** Without a provider (for example in a small test) everything simply uses the defaults. */
export const SettingsContext = createContext<SettingsValue>({
  settings: DEFAULT_SETTINGS,
  update: () => {},
  reset: () => {},
})

export function useSettings(): SettingsValue {
  return useContext(SettingsContext)
}
