import { useEffect, useState } from 'react'
import { isNativeApp } from '../lib/platform.js'

export default function StatusBadge({ modelState }) {
  const native = isNativeApp()
  const [offlineReady, setOfflineReady] = useState(native)

  useEffect(() => {
    if (native || !('serviceWorker' in navigator)) return undefined
    let cancelled = false
    navigator.serviceWorker.ready.then(() => {
      if (!cancelled) setOfflineReady(true)
      if (navigator.storage?.persist) {
        navigator.storage.persist().catch((err) => console.warn('Could not request persistent storage:', err))
      }
    })
    return () => {
      cancelled = true
    }
  }, [native])

  const loading = modelState === 'loading'
  const failed = modelState === 'error'
  const text = failed ? 'Model error' : loading ? 'Loading' : offlineReady ? 'Offline' : 'Ready'
  const tone = failed ? 'status-error' : loading ? 'status-loading' : 'status-ready'

  return <span className={`status-pill ${tone}`}><i />{text}</span>
}
