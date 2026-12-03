import { useSyncExternalStore } from 'react'

/**
 * The Blessing Dip state lives on the party server, so the admin page and the
 * big display always agree. Every change is pushed over Server-Sent Events;
 * polling covers hosts where the stream is buffered by a proxy.
 */

export type RaffleWinner = { id: string; name: string; at: number }

export type RaffleState = {
  names: string[]
  confirmed: boolean
  drawn: string[]
  winner: RaffleWinner | null
}

const EMPTY: RaffleState = { names: [], confirmed: false, drawn: [], winner: null }

let state: RaffleState = EMPTY
let started = false
let source: EventSource | null = null
let refreshing = false

const listeners = new Set<() => void>()

const POLL_INTERVAL = 5000

function notify() {
  listeners.forEach((listener) => listener())
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

function setState(next: RaffleState) {
  const unchanged =
    sameList(state.names, next.names) &&
    sameList(state.drawn, next.drawn) &&
    state.confirmed === next.confirmed &&
    state.winner?.id === next.winner?.id

  if (unchanged) return
  state = next
  notify()
}

async function refresh() {
  if (refreshing) return
  refreshing = true

  try {
    const response = await fetch('/api/raffle', { cache: 'no-store' })
    if (!response.ok) throw new Error(String(response.status))
    const data = (await response.json()) as { raffle?: RaffleState }
    if (!data.raffle) throw new Error('bad payload')
    setState(data.raffle)
  } catch {
    // A failed poll just means the next one tries again; nothing is lost.
  } finally {
    refreshing = false
  }
}

async function send(path: string, body?: unknown): Promise<RaffleState> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })

  const data = (await response.json().catch(() => null)) as {
    raffle?: RaffleState
    error?: string
  } | null

  if (!response.ok || !data?.raffle) {
    throw new Error(data?.error ?? 'The party server did not answer.')
  }

  setState(data.raffle)
  return data.raffle
}

function connect() {
  source?.close()
  source = new EventSource('/api/events')

  source.onmessage = (event) => {
    let message: { type?: string; raffle?: RaffleState }
    try {
      message = JSON.parse(event.data)
    } catch {
      return
    }
    if (message.type === 'raffle' && message.raffle) setState(message.raffle)
  }

  source.onerror = () => {
    if (source?.readyState === EventSource.CLOSED) {
      window.setTimeout(connect, 3000)
    }
  }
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

export function useRaffle(): RaffleState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY)
}

/** Replaces the whole list; the admin has to confirm again afterwards. */
export async function saveNames(names: string[]): Promise<RaffleState> {
  const response = await fetch('/api/raffle', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ names }),
  })

  const data = (await response.json().catch(() => null)) as {
    raffle?: RaffleState
    error?: string
  } | null

  if (!response.ok || !data?.raffle) {
    throw new Error(data?.error ?? 'The name list could not be saved.')
  }

  setState(data.raffle)
  return data.raffle
}

export function confirmNames(): Promise<RaffleState> {
  return send('/api/raffle/confirm')
}

export function drawWinner(): Promise<RaffleState> {
  return send('/api/raffle/draw')
}

/** Moves a name out of the dip and into the recycle bin without drawing it. */
export function moveToBin(name: string): Promise<RaffleState> {
  return send('/api/raffle/bin', { name })
}

/** Puts a drawn name from the recycle bin back into the dip. */
export function restoreName(name: string): Promise<RaffleState> {
  return send('/api/raffle/restore', { name })
}

/** Hides the winner from the big screen; the drawn list is kept. */
export function clearScreen(): Promise<RaffleState> {
  return send('/api/raffle/reset', { newRound: false })
}

/** Puts everyone from the recycle bin back in the dip for another round. */
export function startNewRound(): Promise<RaffleState> {
  return send('/api/raffle/reset', { newRound: true })
}
