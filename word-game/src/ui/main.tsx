import '@fontsource-variable/noto-sans-georgian/index.css'
import '@fontsource-variable/noto-serif-georgian/index.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { answerServiceWorker } from '../online/notifications.ts'
import { App } from './App.tsx'

answerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
