import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SettingsProvider } from './settings/SettingsContext'

function renderApp() {
  return render(
    <SettingsProvider>
      <App />
    </SettingsProvider>,
  )
}

describe('App settings menu', () => {
  beforeEach(() => {
    localStorage.clear()
    // The catalog is down, so the search form is the manual one: simple to type into.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ message: 'x' }, { status: 503 }))),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the settings from the menu and returns to the search', async () => {
    const user = userEvent.setup()
    renderApp()
    expect(screen.queryByRole('region', { name: 'Налаштування' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Налаштування' }))

    expect(screen.getByRole('region', { name: 'Налаштування' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Налаштування' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Пошук деталей' })).not.toHaveAttribute('aria-current')

    await user.click(screen.getByRole('button', { name: 'Пошук деталей' }))

    expect(screen.queryByRole('region', { name: 'Налаштування' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Пошук деталей' })).toHaveAttribute('aria-current', 'page')
  })

  it('hides the search, without losing what was typed, while the settings are open', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.type(await screen.findByLabelText('Марка'), 'Audi')

    await user.click(screen.getByRole('button', { name: 'Налаштування' }))
    expect(screen.getByLabelText('Марка')).not.toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Пошук деталей' }))
    expect(screen.getByLabelText('Марка')).toHaveValue('Audi')
  })

  it('keeps the page title whichever page is open', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('button', { name: 'Налаштування' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Підбір автозапчастин' })).toBeInTheDocument()
  })
})
