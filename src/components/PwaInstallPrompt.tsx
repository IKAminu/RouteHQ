import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const VISIT_KEY = 'routehq:pwa-prompt-visits-v2'
const SESSION_KEY = 'routehq:pwa-prompt-counted-this-session-v2'
const INSTALLED_KEY = 'routehq:pwa-installed'

export function PwaInstallPrompt() {
  const [visible, setVisible] = useState(false)
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px) and (pointer: fine)').matches
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)

    if (!desktop || standalone || localStorage.getItem(INSTALLED_KEY) === 'true') return

    let visits = Number(localStorage.getItem(VISIT_KEY) || '0')
    if (sessionStorage.getItem(SESSION_KEY) !== 'true') {
      visits += 1
      localStorage.setItem(VISIT_KEY, String(visits))
      sessionStorage.setItem(SESSION_KEY, 'true')
    }

    if (visits > 2) return

    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallPromptEvent)
      setFallback(false)
    }
    const onInstalled = () => {
      localStorage.setItem(INSTALLED_KEY, 'true')
      setVisible(false)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)

    // Register after listening so a browser install event cannot be missed.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // The install button will explain when the browser cannot offer its prompt.
      })
    }

    const timer = window.setTimeout(() => setVisible(true), 1100)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  async function install() {
    if (!installEvent) {
      setFallback(true)
      return
    }
    setBusy(true)
    try {
      await installEvent.prompt()
      const choice = await installEvent.userChoice
      if (choice.outcome === 'accepted') {
        localStorage.setItem(INSTALLED_KEY, 'true')
        setVisible(false)
      }
      setInstallEvent(null)
    } catch {
      setFallback(true)
    } finally {
      setBusy(false)
    }
  }

  if (!visible) return null

  return (
    <div className="pwa-prompt-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setVisible(false)
    }}>
      <section className="pwa-prompt" role="dialog" aria-modal="true" aria-labelledby="pwa-prompt-title">
        <button className="pwa-prompt-close" type="button" aria-label="Close" onClick={() => setVisible(false)}>
          <X size={17} />
        </button>
        <div className="pwa-prompt-icon"><Download size={20} /></div>
        <h2 id="pwa-prompt-title">Install RouteHQ</h2>
        <p>Keep RouteHQ close. Install it on your computer for a cleaner, app-like experience.</p>
        <button className="button button-primary pwa-prompt-install" type="button" disabled={busy} onClick={install}>
          {busy ? 'Opening…' : 'Install RouteHQ'}
        </button>
        {fallback && <p className="pwa-prompt-hint" role="status">Your browser hasn't made its install prompt available yet. Refresh RouteHQ and try again, or use the browser's install option if it appears.</p>}
        <button className="pwa-prompt-later" type="button" onClick={() => setVisible(false)}>Maybe later</button>
      </section>
    </div>
  )
}
