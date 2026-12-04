import { useSyncExternalStore } from 'react'
import { onStreamMessage } from './eventStream'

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
  /** The winner is kept while hidden, so it can go back on the screen. */
  hidden: boolean
  /** When the winner last went up; the newest reveal owns the display. */
  shownAt: number
  /** List text still being edited, so a refresh keeps unsaved typing. */
  draft: string | null
  /** Bumped by the server on every real change; guards against stale writes. */
  rev: number
}

const EMPTY: RaffleState = {
  names: [],
  confirmed: false,
  drawn: [],
  winner: null,
  hidden: false,
  shownAt: 0,
  draft: null,
  rev: 0,
}

let state: RaffleState = EMPTY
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

function setState(next: RaffleState) {
  const unchanged =
    sameList(state.names, next.names) &&
    sameList(state.drawn, next.drawn) &&
    state.confirmed === next.confirmed &&
    state.winner?.id === next.winner?.id &&
    state.hidden === next.hidden &&
    state.shownAt === next.shownAt &&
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
    const response = await fetch('/api/raffle', { cache: 'no-store' })
    if (!response.ok) throw new Error(String(response.status))
    const data = (await response.json()) as { raffle?: RaffleState }
    if (!data.raffle) throw new Error('bad payload')
    if (startedAt === actionSeq) setState(data.raffle)
  } catch {
    // A failed poll just means the next one tries again; nothing is lost.
  } finally {
    refreshing = false
  }
}

async function send(path: string, body?: unknown): Promise<RaffleState> {
  actionSeq += 1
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
  onStreamMessage((message) => {
    const raffle = message.raffle as RaffleState | undefined
    if (message.type === 'raffle' && raffle) setState(raffle)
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

export function useRaffle(): RaffleState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY)
}

/** Replaces the whole list; the admin has to confirm again afterwards. */
export async function saveNames(names: string[]): Promise<RaffleState> {
  actionSeq += 1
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

/**
 * Saves the textarea as typed, without touching the confirmed list. `rev` is the
 * state the typing belongs to, so the server can drop a draft that arrives after
 * the list was saved, confirmed, or dipped from.
 */
export async function saveDraft(text: string, rev: number): Promise<RaffleState> {
  const startedAt = actionSeq
  const response = await fetch('/api/raffle/draft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, rev }),
  })

  const data = (await response.json().catch(() => null)) as {
    raffle?: RaffleState
    error?: string
  } | null

  if (!response.ok || !data?.raffle) {
    throw new Error(data?.error ?? 'The draft could not be saved.')
  }

  // Ignore the reply if the list was saved or dipped while it was in flight.
  if (startedAt === actionSeq) setState(data.raffle)
  return data.raffle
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

/** Hides the winner from the big screen; the winner itself is kept. */
export function clearScreen(): Promise<RaffleState> {
  return send('/api/raffle/hide')
}

/** Puts the hidden winner back on the big screen. */
export function showWinner(): Promise<RaffleState> {
  return send('/api/raffle/show')
}

/** Puts everyone from the recycle bin back in the dip for another round. */
export function startNewRound(): Promise<RaffleState> {
  return send('/api/raffle/reset', { newRound: true })
}
