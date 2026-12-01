import { z } from 'zod'

export const THEMES = ['system', 'dark', 'light'] as const
export const SCALES = [90, 100, 110, 125] as const
export const DENSITIES = ['comfortable', 'compact'] as const

export type Theme = (typeof THEMES)[number]
export type ResolvedTheme = 'dark' | 'light'
export type Scale = (typeof SCALES)[number]
export type Density = (typeof DENSITIES)[number]

export interface Settings {
  readonly theme: Theme
  /** Text size as a percentage of the browser default. */
  readonly scale: Scale
  readonly density: Density
  /** Look up pictures of parts on the web. Each new picture costs one search. */
  readonly showPhotos: boolean
  readonly reduceMotion: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  scale: 100,
  density: 'comfortable',
  showPhotos: true,
  reduceMotion: false,
}

/** One key, versioned, so a future change of shape can ignore old data. */
export const STORAGE_KEY = 'parts.settings.v1'

/** Each field falls back on its own, so one bad value never resets the rest. */
const settingsSchema = z.object({
  theme: z.enum(THEMES).catch(DEFAULT_SETTINGS.theme),
  scale: z
    .custom<Scale>((value) => SCALES.some((scale) => scale === value))
    .catch(DEFAULT_SETTINGS.scale),
  density: z.enum(DENSITIES).catch(DEFAULT_SETTINGS.density),
  showPhotos: z.boolean().catch(DEFAULT_SETTINGS.showPhotos),
  reduceMotion: z.boolean().catch(DEFAULT_SETTINGS.reduceMotion),
})

function readStored(): unknown {
  try {
    const text = localStorage.getItem(STORAGE_KEY)
    return text === null ? null : (JSON.parse(text) as unknown)
  } catch {
    // Storage blocked or the text is not JSON: start from the defaults.
    return null
  }
}

export function loadSettings(): Settings {
  const stored = readStored()
  const candidate = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? stored : {}
  return settingsSchema.parse(candidate)
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Private window or full storage: the settings still apply until the page is closed.
  }
}

export function resolveTheme(theme: Theme, systemPrefersDark: boolean): ResolvedTheme {
  if (theme === 'system') return systemPrefersDark ? 'dark' : 'light'
  return theme
}

/** Dark is the app's own look, so it is also the answer when the browser cannot say. */
export function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
}

/** Writes the settings onto the root element, where the stylesheet reads them. */
export function applySettings(
  settings: Settings,
  root: HTMLElement = document.documentElement,
  prefersDark: boolean = systemPrefersDark(),
): void {
  root.dataset.theme = resolveTheme(settings.theme, prefersDark)
  root.dataset.density = settings.density
  root.dataset.motion = settings.reduceMotion ? 'reduced' : 'full'
  root.style.fontSize = `${settings.scale}%`
}
