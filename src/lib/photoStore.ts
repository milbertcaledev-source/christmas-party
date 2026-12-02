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
}

export type PhotoStatus = 'loading' | 'ready' | 'error'

const EMPTY: readonly Photo[] = []

let photos: Photo[] = []
let status: PhotoStatus = 'loading'
let started = false
let retry: number | null = null
let source: EventSource | null = null

const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

function setPhotos(next: Photo[]) {
  photos = next
  status = 'ready'
  if (retry !== null) {
    window.clearTimeout(retry)
    retry = null
  }
  notify()
}

function setError() {
  status = 'error'
  notify()
  if (retry === null) {
    retry = window.setTimeout(() => {
      retry = null
      void refresh()
    }, 4000)
  }
}

async function refresh() {
  try {
    const response = await fetch('/api/photos', { cache: 'no-store' })
    if (!response.ok) throw new Error(String(response.status))
    const data: unknown = await response.json()
    const list = (data as { photos?: unknown }).photos
    if (!Array.isArray(list)) throw new Error('bad payload')
    setPhotos(list as Photo[])
  } catch {
    setError()
  }
}

function connect() {
  source?.close()
  source = new EventSource('/api/events')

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
    headers: { 'Content-Type': 'image/jpeg' },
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

export async function removePhoto(id: string) {
  setPhotos(photos.filter((photo) => photo.id !== id))
  await fetch(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
}

export async function clearPhotos() {
  setPhotos([])
  await fetch('/api/photos', { method: 'DELETE' }).catch(() => {})
}
