import { useSyncExternalStore } from 'react'

/**
 * Photos are stored as files by the little server in `server/index.mjs`, so
 * there is no size or count limit. The display listens to the same server over
 * Server-Sent Events, so uploads show up without reloading anything.
 */

export type Photo = {
  id: string
  name: string
  url: string
  addedAt: number
  width: number | null
  height: number | null
  bytes?: number
  /** True when this device uploaded the photo, so only it may remove it. */
  mine?: boolean
}

export type PhotoStatus = 'loading' | 'ready' | 'error'

const EMPTY: readonly Photo[] = []

let photos: Photo[] = []
let status: PhotoStatus = 'loading'
let started = false
let retry: number | null = null
let poll: number | null = null
let source: EventSource | null = null

/** How often to fall back to polling when the event stream is not delivering. */
const POLL_INTERVAL = 6000

const OWNER_KEY = 'liwanag.photo-owner'

/**
 * An anonymous per-browser id. The server records it with every upload and
 * refuses deletes from any other device, so nobody can remove someone else's
 * photo. Clearing site data makes this browser a new device.
 */
const deviceId = (() => {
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

const ownerHeaders = { 'x-photo-owner': deviceId }

const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

function setPhotos(next: Photo[]) {
  // Polling returns the same list over and over; only notify on real changes.
  const unchanged =
    status === 'ready' &&
    photos.length === next.length &&
    photos.every((photo, index) => photo.id === next[index].id && photo.url === next[index].url)

  if (!unchanged) {
    photos = next
    status = 'ready'
    notify()
  }
  if (retry !== null) {
    window.clearTimeout(retry)
    retry = null
  }
}

function setError() {
  // Keep showing photos we already have; a failed poll should not blank the page.
  if (photos.length) return
  status = 'error'
  notify()
  if (retry === null) {
    retry = window.setTimeout(() => {
      retry = null
      void refresh()
    }, 4000)
  }
}

let refreshing = false

async function refresh() {
  if (refreshing) return
  refreshing = true

  try {
    const response = await fetch('/api/photos', { cache: 'no-store', headers: ownerHeaders })
    if (!response.ok) throw new Error(String(response.status))
    const data: unknown = await response.json()
    const list = (data as { photos?: unknown }).photos
    if (!Array.isArray(list)) throw new Error('bad payload')
    setPhotos(list as Photo[])
  } catch {
    setError()
  } finally {
    refreshing = false
  }
}

/**
 * Some hosts sit behind a proxy that buffers or never opens a streaming
 * response, which leaves the display stuck until a reload. Polling keeps it in
 * sync regardless; when SSE does work it is still what makes things instant.
 */
function startPolling() {
  if (poll !== null) return

  poll = window.setInterval(() => {
    if (document.visibilityState === 'visible') void refresh()
  }, POLL_INTERVAL)
}

function connect() {
  source?.close()
  source = new EventSource(`/api/events?owner=${encodeURIComponent(deviceId)}`)

  source.onmessage = (event) => {
    let message: { type?: string; photos?: Photo[]; photo?: Photo; id?: string }
    try {
      message = JSON.parse(event.data)
    } catch {
      return
    }

    if (message.type === 'photos' && Array.isArray(message.photos)) {
      setPhotos(message.photos)
    } else if (message.type === 'added' && message.photo) {
      const photo = message.photo
      setPhotos([...photos.filter((item) => item.id !== photo.id), photo])
    } else if (message.type === 'removed' && message.id) {
      setPhotos(photos.filter((item) => item.id !== message.id))
    }
  }

  source.onerror = () => {
    // EventSource reconnects on its own; a full reload covers a server restart.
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
  startPolling()

  // Catch up as soon as the display is looked at again, or the network returns.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refresh()
  })
  window.addEventListener('focus', () => void refresh())
  window.addEventListener('online', () => void refresh())
  window.addEventListener('pageshow', () => void refresh())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  start()
  return () => listeners.delete(listener)
}

export function usePhotos(): Photo[] {
  return useSyncExternalStore(subscribe, () => photos, () => EMPTY as Photo[])
}

export function usePhotoStatus(): PhotoStatus {
  return useSyncExternalStore(subscribe, () => status, () => 'loading' as PhotoStatus)
}

/* ------------------------------- uploads -------------------------------- */

const MAX_WIDTH = 1080
const MAX_HEIGHT = 720

type Compressed = { blob: Blob; width: number; height: number }

/** Landscape fits inside 1080×720, portrait inside 720×1080. Never upscaled. */
async function compress(file: File): Promise<Compressed> {
  const bitmap = await createImageBitmap(file)
  const landscape = bitmap.width >= bitmap.height
  const maxWidth = landscape ? MAX_WIDTH : MAX_HEIGHT
  const maxHeight = landscape ? MAX_HEIGHT : MAX_WIDTH
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height)
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Could not read that image.')
  }

  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.82),
  )
  if (!blob) throw new Error('Could not prepare that image.')
  return { blob, width, height }
}

async function uploadPhoto(file: File): Promise<Photo> {
  const { blob, width, height } = await compress(file)
  const params = new URLSearchParams({
    name: file.name || 'Photo',
    w: String(width),
    h: String(height),
  })

  const response = await fetch(`/api/photos?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', ...ownerHeaders },
    body: blob,
  })

  if (!response.ok) {
    const message = await response
      .json()
      .then((data: unknown) => (data as { error?: string }).error)
      .catch(() => null)
    throw new Error(message ?? 'Upload failed.')
  }

  const { photo } = (await response.json()) as { photo: Photo }
  // The server pushes this too, but applying it here keeps the grid instant.
  setPhotos([...photos.filter((item) => item.id !== photo.id), photo])
  return photo
}

export type AddResult = {
  added: number
  failed: string[]
}

/** Uploads one file at a time so a big batch never stalls the page. */
export async function addPhotos(
  files: File[],
  onProgress?: (done: number, total: number) => void,
): Promise<AddResult> {
  const failed: string[] = []
  let added = 0

  for (const [index, file] of files.entries()) {
    onProgress?.(index, files.length)

    if (!file.type.startsWith('image/')) {
      failed.push(`${file.name} is not an image`)
      continue
    }

    try {
      await uploadPhoto(file)
      added += 1
    } catch (error) {
      failed.push(
        `${file.name}: ${error instanceof Error ? error.message : 'could not upload'}`,
      )
    }
  }

  onProgress?.(files.length, files.length)
  return { added, failed }
}

/** Removes one of this device's photos. Returns an error message on refusal. */
export async function removePhoto(id: string): Promise<string | null> {
  const target = photos.find((photo) => photo.id === id)
  if (target?.mine === false) return 'You can only remove photos you added.'

  const previous = photos
  setPhotos(photos.filter((photo) => photo.id !== id))

  try {
    const response = await fetch(`/api/photos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: ownerHeaders,
    })
    if (!response.ok) {
      const message = await response
        .json()
        .then((data: unknown) => (data as { error?: string }).error)
        .catch(() => null)
      setPhotos(previous)
      return message ?? 'That photo could not be removed.'
    }
    return null
  } catch {
    setPhotos(previous)
    return 'That photo could not be removed.'
  }
}

/** Clears only this device's photos; other devices keep theirs. */
export async function clearPhotos(): Promise<string | null> {
  const previous = photos
  setPhotos(photos.filter((photo) => photo.mine === false))

  try {
    const response = await fetch('/api/photos', { method: 'DELETE', headers: ownerHeaders })
    if (!response.ok) {
      setPhotos(previous)
      return 'Your photos could not be removed.'
    }
    return null
  } catch {
    setPhotos(previous)
    return 'Your photos could not be removed.'
  }
}
