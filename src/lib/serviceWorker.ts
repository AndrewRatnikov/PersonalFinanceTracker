import { reportError } from './errorReport'

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .catch((err: unknown) => reportError(err, 'service-worker'))
}
