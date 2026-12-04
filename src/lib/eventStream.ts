import { deviceId } from './deviceId'

/**
 * One Server-Sent Events connection per tab, shared by every store.
 *
 * A browser only allows about six connections to one origin. Photos, the
 * Blessing Dip, and the exchange gift each used to open their own stream, so
 * two open tabs could fill that budget and a fresh page load would then wait
 * for a free connection — which looked like the whole app taking ages to load.
 * Keeping a single stream halves the worst case to one connection per tab.
 *
 * The stream also closes while the tab is hidden: a background tab does not need
 * live updates, and its stores catch up when it is looked at again.
 */

export type StreamMessage = { type?: string } & Record<string, unknown>

type Handler = (message: StreamMessage) => void

const handlers = new Set<Handler>()
let source: EventSource | null = null
let retry: number | null = null
let watching = false

function dispatch(message: StreamMessage) {
  handlers.forEach((handler) => handler(message))
}

function open() {
  if (source || handlers.size === 0) return
  if (document.visibilityState === 'hidden') return

  const stream = new EventSource(`/api/events?owner=${encodeURIComponent(deviceId)}`)
  source = stream

  stream.onmessage = (event) => {
    let message: StreamMessage
    try {
      message = JSON.parse(event.data) as StreamMessage
    } catch {
      return
    }
    if (message && typeof message === 'object') dispatch(message)
  }

  stream.onerror = () => {
    // The browser reconnects on its own unless the stream was closed for good.
    if (stream.readyState !== EventSource.CLOSED) return
    if (source === stream) source = null
    if (retry !== null) return
    retry = window.setTimeout(() => {
      retry = null
      open()
    }, 3000)
  }
}

function close() {
  if (!source) return
  const stream = source
  source = null
  stream.close()
}

function watch() {
  if (watching) return
  watching = true

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') open()
    else close()
  })
  window.addEventListener('online', open)
  window.addEventListener('pageshow', open)
  window.addEventListener('pagehide', close)
}

export function onStreamMessage(handler: Handler): () => void {
  handlers.add(handler)
  watch()
  open()

  return () => {
    handlers.delete(handler)
    if (handlers.size === 0) close()
  }
}
