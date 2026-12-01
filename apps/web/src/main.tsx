import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { SettingsProvider } from './settings/SettingsContext.tsx'
import { applySettings, loadSettings } from './settings/settings.ts'

// Apply the saved look before the first paint, so a light theme never flashes dark.
applySettings(loadSettings())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </StrictMode>,
)
