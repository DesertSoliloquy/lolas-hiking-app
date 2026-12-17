// The phone apps' promise: no internet unless you turn it on.
// Besides each feature checking canUseInternet(), this guard refuses any request to
// another computer while the app is offline. Sync is the one exception: it only ever
// runs when you tap a button on the Sync tab, and that tap is your permission.

import { isNative } from './platform'
import { settings } from './settings.svelte'

export class OfflineError extends Error {
  constructor() {
    super('The app is offline. Turn on "Online" on the map to use the internet.')
  }
}

function allowed(url: string): boolean {
  let u: URL
  try {
    u = new URL(url, location.href)
  } catch {
    return true
  }
  if (u.origin === location.origin || u.protocol === 'data:' || u.protocol === 'blob:') return true
  if (settings.online) return true
  try {
    return u.origin === new URL(settings.syncUrl).origin
  } catch {
    return false
  }
}

export function installNetGuard(): void {
  if (!isNative) return
  const realFetch = window.fetch.bind(window)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!allowed(url)) return Promise.reject(new OfflineError())
    return realFetch(input, init)
  }
  const realOpen = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    if (!allowed(String(url))) throw new OfflineError()
    return (realOpen as (...a: unknown[]) => void).call(this, method, url, ...rest)
  } as typeof XMLHttpRequest.prototype.open
}
