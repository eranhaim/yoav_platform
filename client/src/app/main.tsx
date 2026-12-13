import '@fontsource-variable/heebo'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { captureAttribution } from '../lib/metrics'
import '../styles/base.css'
import '../ui/kit.css'
import App from './App'

captureAttribution()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
