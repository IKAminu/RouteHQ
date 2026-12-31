import '@fontsource-variable/inter'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { PwaInstallPrompt } from './components/PwaInstallPrompt'
import { AppErrorBoundary } from './components/AppErrorScreen'
import './index.css'
import './theme/glass.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary><App /><PwaInstallPrompt /></AppErrorBoundary>
  </React.StrictMode>,
)
