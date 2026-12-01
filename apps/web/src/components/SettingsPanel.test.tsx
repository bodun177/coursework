import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { STORAGE_KEY } from '../settings/settings'
import { SettingsProvider } from '../settings/SettingsContext'
import { SettingsPanel } from './SettingsPanel'

function renderPanel() {
  return render(
    <SettingsProvider>
      <SettingsPanel />
    </SettingsProvider>,
  )
}

function saved(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>
}

describe('SettingsPanel', () => {
  beforeEach(() => {
    localStorage.clear()
    const root = document.documentElement
    delete root.dataset.theme
    delete root.dataset.density
    delete root.dataset.motion
    root.style.fontSize = ''
  })

  it('starts from the defaults', () => {
    renderPanel()

    expect(screen.getByRole('radio', { name: 'Системна' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '100%' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Звичайна' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Показувати фото запчастин/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Зменшити анімації/ })).not.toBeChecked()
  })

  it('applies and remembers the chosen theme', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('radio', { name: 'Світла' }))

    expect(document.documentElement.dataset.theme).toBe('light')
    expect(saved().theme).toBe('light')
  })

  it('applies and remembers the chosen scale', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('radio', { name: '125%' }))

    expect(document.documentElement.style.fontSize).toBe('125%')
    expect(saved().scale).toBe(125)
  })

  it('applies and remembers the chosen density', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('radio', { name: 'Компактна' }))

    expect(document.documentElement.dataset.density).toBe('compact')
    expect(saved().density).toBe('compact')
  })

  it('turns the part photos off and on', async () => {
    const user = userEvent.setup()
    renderPanel()
    const photos = screen.getByRole('checkbox', { name: /Показувати фото запчастин/ })

    await user.click(photos)
    expect(photos).not.toBeChecked()
    expect(saved().showPhotos).toBe(false)

    await user.click(photos)
    expect(photos).toBeChecked()
    expect(saved().showPhotos).toBe(true)
  })

  it('reduces the animations', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('checkbox', { name: /Зменшити анімації/ }))

    expect(document.documentElement.dataset.motion).toBe('reduced')
    expect(saved().reduceMotion).toBe(true)
  })

  it('shows and applies what was saved earlier', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: 'light', scale: 110 }))

    renderPanel()

    expect(screen.getByRole('radio', { name: 'Світла' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '110%' })).toBeChecked()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.style.fontSize).toBe('110%')
  })

  it('puts every setting back to its default', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.click(screen.getByRole('radio', { name: 'Світла' }))
    await user.click(screen.getByRole('radio', { name: '125%' }))
    await user.click(screen.getByRole('checkbox', { name: /Показувати фото запчастин/ }))

    await user.click(screen.getByRole('button', { name: /Скинути/ }))

    expect(screen.getByRole('radio', { name: 'Системна' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '100%' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Показувати фото запчастин/ })).toBeChecked()
    expect(document.documentElement.style.fontSize).toBe('100%')
  })
})
