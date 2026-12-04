/**
 * An anonymous per-browser id. The server records it with every upload and
 * refuses deletes from any other device, so nobody can remove someone else's
 * photo. Clearing site data makes this browser a new device.
 */
const OWNER_KEY = 'liwanag.photo-owner'

export const deviceId = (() => {
  try {
    const saved = window.localStorage.getItem(OWNER_KEY)
    if (saved) return saved
    const created =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(16).slice(2)}`
    window.localStorage.setItem(OWNER_KEY, created)
    return created
  } catch {
    return 'unknown-device'
  }
})()
