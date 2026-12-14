import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './ErrorBoundary'
import { configureEngine } from './db'

// Use the wasm file bundled with the installed sql.js version, so the two never drift apart.
configureEngine({ locateFile: () => wasmUrl })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
