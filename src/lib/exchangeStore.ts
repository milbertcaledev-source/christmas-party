import { useSyncExternalStore } from 'react'
import { onStreamMessage } from './eventStream'

/**
 * The exchange gift lives on the party server next to the Blessing Dip. The
 * admin sets a list, confirms it, and starting the exchange pairs everyone up.
 * The pairings are pushed to the big display over Server-Sent Events.
 */

export type ExchangePair = { giver: string; receiver: string }

export type ExchangeState = {
  names: string[]
  confirmed: boolean
  pairs: ExchangePair[] | null
  /** When the current pairings were made; used to replay the reveal once. */
  at: number | null
  /** The pairings are kept while hidden, so they can go back on the screen. */
  visible: boolean
  /** When the pairings last went up; the newest reveal owns the display. */
  shownAt: number
  /** The plain name list is on the big screen so guests can check it. */
  listVisible: boolean
  /** When the name list last went up; it competes with the results. */
  listAt: number
  /** List text still being edited, so a refresh keeps unsaved typing. */
  draft: string | null
  /** Bumped by the server on every real change; guards against stale writes. */
  rev: number
}

const EMPTY: ExchangeState = {
  names: [],
  confirmed: false,
  pairs: null,
  at: null,
  visible: false,
  shownAt: 0,
  listVisible: false,
  listAt: 0,
  draft: null,
  rev: 0,
}

let state: ExchangeState = EMPTY
let started = false
let refreshing = false
// Bumped whenever a real action starts. Reads and draft saves that began
// before an action must not overwrite the state that action produced.
let actionSeq = 0

const listeners = new Set<() => void>()

const POLL_INTERVAL = 5000

function notify() {
  listeners.forEach((listener) => listener())
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

function samePairs(a: ExchangePair[] | null, b: ExchangePair[] | null) {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  return a.every(
    (pair, index) => pair.giver === b[index].giver && pair.receiver === b[index].receiver,
  )
}

function setState(next: ExchangeState) {
  const unchanged =
    sameList(state.names, next.names) &&
    state.confirmed === next.confirmed &&
    state.at === next.at &&
    samePairs(state.pairs, next.pairs) &&
    state.visible === next.visible &&
    state.shownAt === next.shownAt &&
    state.listVisible === next.listVisible &&
    state.listAt === next.listAt &&
    state.draft === next.draft
  if (unchanged) return
  state = next
  notify()
}

async function refresh() {
  if (refreshing) return
  refreshing = true
  const startedAt = actionSeq

  try {
    const response = await fetch('/api/exchange', { cache: 'no-store' })
    if (!response.ok) throw new Error(String(response.status))
    const data = (await response.json()) as { exchange?: ExchangeState }
    if (!data.exchange) throw new Error('bad payload')
    if (startedAt === actionSeq) setState(data.exchange)
  } catch {
    // The next poll tries again.
  } finally {
    refreshing = false
  }
}

async function send(path: string, body?: unknown): Promise<ExchangeState> {
  actionSeq += 1
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })

  const data = (await response.json().catch(() => null)) as {
    exchange?: ExchangeState
    error?: string
  } | null

  if (!response.ok || !data?.exchange) {
    throw new Error(data?.error ?? 'The party server did not answer.')
  }

  setState(data.exchange)
  return data.exchange
}

function connect() {
  onStreamMessage((message) => {
    const exchange = message.exchange as ExchangeState | undefined
    if (message.type === 'exchange' && exchange) setState(exchange)
  })
}

function start() {
  if (started) return
  started = true
  void refresh()
  connect()

  window.setInterval(() => {
    if (document.visibilityState === 'visible') void refresh()
  }, POLL_INTERVAL)

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refresh()
  })
  window.addEventListener('focus', () => void refresh())
  window.addEventListener('online', () => void refresh())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  start()
  return () => listeners.delete(listener)
}

export function useExchange(): ExchangeState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY)
}

/** Replaces the exchange list; it has to be confirmed again afterwards. */
export async function saveExchangeNames(names: string[]): Promise<ExchangeState> {
  actionSeq += 1
  const response = await fetch('/api/exchange', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ names }),
  })

  const data = (await response.json().catch(() => null)) as {
    exchange?: ExchangeState
    error?: string
  } | null

  if (!response.ok || !data?.exchange) {
    throw new Error(data?.error ?? 'The exchange list could not be saved.')
  }

  setState(data.exchange)
  return data.exchange
}

export function confirmExchange(): Promise<ExchangeState> {
  return send('/api/exchange/confirm')
}

/**
 * Saves the textarea as typed, without touching the confirmed list. `rev` is the
 * state the typing belongs to, so the server can drop a draft that arrives after
 * the list was saved, confirmed, or started.
 */
export async function saveExchangeDraft(text: string, rev: number): Promise<ExchangeState> {
  const startedAt = actionSeq
  const response = await fetch('/api/exchange/draft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, rev }),
  })

  const data = (await response.json().catch(() => null)) as {
    exchange?: ExchangeState
    error?: string
  } | null

  if (!response.ok || !data?.exchange) {
    throw new Error(data?.error ?? 'The draft could not be saved.')
  }

  // Ignore the reply if the list was saved or started while it was in flight.
  if (startedAt === actionSeq) setState(data.exchange)
  return data.exchange
}

/** Pairs everyone up and reveals all of the pairings on the big screen. */
export function startExchange(): Promise<ExchangeState> {
  return send('/api/exchange/start')
}

/** Hides the pairings from the big screen; the pairings themselves are kept. */
export function clearExchange(): Promise<ExchangeState> {
  return send('/api/exchange/clear')
}

/** Puts the hidden pairings back on the big screen. */
export function showExchangeResult(): Promise<ExchangeState> {
  return send('/api/exchange/show')
}

/** Puts the plain name list on the big screen so guests can check their name. */
export function showNameList(): Promise<ExchangeState> {
  return send('/api/exchange/names/show')
}

/** Takes the plain name list off the big screen. */
export function hideNameList(): Promise<ExchangeState> {
  return send('/api/exchange/names/hide')
}

/** Throws the pairings away; the confirmed list stays for another draw. */
export function resetExchange(): Promise<ExchangeState> {
  return send('/api/exchange/reset')
}
