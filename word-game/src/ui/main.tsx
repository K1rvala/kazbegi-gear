import '@fontsource-variable/noto-sans-georgian/index.css'
import '@fontsource-variable/noto-serif-georgian/index.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
