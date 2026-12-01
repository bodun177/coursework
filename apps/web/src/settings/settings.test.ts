import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  applySettings,
  loadSettings,
  resolveTheme,
  saveSettings,
} from './settings'

describe('loadSettings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts from the defaults when nothing was saved', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('reads what was saved', () => {
    const saved = { theme: 'light', scale: 110, density: 'compact', showPhotos: false, reduceMotion: true }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))

    expect(loadSettings()).toEqual(saved)
  })

  it('replaces only the invalid fields with defaults and keeps the valid ones', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ theme: 'neon', scale: 300, density: 'compact', showPhotos: 'yes' }),
    )

    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, density: 'compact' })
  })

  it.each(['{not json', '42', 'null', '"text"', '[]'])('uses the defaults for %s', (text) => {
    localStorage.setItem(STORAGE_KEY, text)

    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('uses the defaults when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
  })
})

describe('saveSettings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stores the settings as JSON under one key', () => {
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'light' })

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({ theme: 'light' })
  })

  it('does not fail when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow()
  })
})

describe('resolveTheme', () => {
  it('follows the system when asked to', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('keeps an explicit choice whatever the system prefers', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('applySettings', () => {
  it('describes the settings on the root element for the stylesheet', () => {
    const root = document.createElement('html')

    applySettings(
      { theme: 'system', scale: 125, density: 'compact', showPhotos: true, reduceMotion: true },
      root,
      false,
    )

    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.density).toBe('compact')
    expect(root.dataset.motion).toBe('reduced')
    expect(root.style.fontSize).toBe('125%')
  })

  it('marks full motion when animations are not reduced', () => {
    const root = document.createElement('html')

    applySettings(DEFAULT_SETTINGS, root, true)

    expect(root.dataset.motion).toBe('full')
    expect(root.dataset.theme).toBe('dark')
  })
})
