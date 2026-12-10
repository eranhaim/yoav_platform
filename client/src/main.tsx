import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import { captureAttribution } from './lib/metrics'
import './index.css'
import './themes/prism/theme.css'
import './themes/play/theme.css'
import './themes/world/theme.css'
import './themes/elite/theme.css'

captureAttribution()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
