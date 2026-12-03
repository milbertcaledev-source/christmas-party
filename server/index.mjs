import { createServer as createHttpServer } from 'node:http'
import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

/**
 * Liwanag ng Pasko — party display server.
 *
 * Serves the built app (or Vite in dev) and keeps the uploaded photos as real
 * files on disk, so there is no size or count limit. New photos are pushed to
 * the display over Server-Sent Events as soon as they are saved.
 *
 *   npm run dev     # Vite + API on http://localhost:5199
 *   npm start       # built app + API
 */

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const uploadsDir = path.join(root, 'server', 'uploads')
const manifestPath = path.join(uploadsDir, 'manifest.json')
const distDir = path.join(root, 'dist')

const isProd = process.argv.includes('--prod') || process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT ?? 5199)
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024

/* ------------------------------- manifest ------------------------------- */

let manifest = null
let manifestWrite = Promise.resolve()

async function loadManifest() {
  if (manifest) return manifest
  try {
    const raw = await fs.readFile(manifestPath, 'utf8')
    const parsed = JSON.parse(raw)
    manifest = Array.isArray(parsed) ? parsed : []
  } catch {
    manifest = []
  }
  return manifest
}

function saveManifest() {
  const snapshot = JSON.stringify(manifest, null, 2)
  manifestWrite = manifestWrite
    .then(async () => {
      await fs.mkdir(uploadsDir, { recursive: true })
      await fs.writeFile(manifestPath, snapshot)
    })
    .catch((error) => console.error('[photos] could not write manifest:', error))
  return manifestWrite
}

/* --------------------------------- raffle -------------------------------- */

/**
 * The Blessing Dip: a name list, confirmation, and one winner at a time.
 * All of it lives on disk so a refresh never loses the list, and every change
 * is pushed to the big screen over the same event stream as the photos.
 */
const rafflePath = path.join(uploadsDir, 'raffle.json')
let raffle = null
let raffleWrite = Promise.resolve()

const cleanName = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)

async function loadRaffle() {
  if (raffle) return raffle
  try {
    const parsed = JSON.parse(await fs.readFile(rafflePath, 'utf8'))
    const drawn = Array.isArray(parsed.drawn) ? parsed.drawn.map(cleanName).filter(Boolean) : []
    const binned = new Set(drawn)
    const names = Array.isArray(parsed.names)
      ? parsed.names.map(cleanName).filter(Boolean)
      : []

    raffle = {
      // A name lives in the dip or in the bin, never both. This also repairs
      // state saved before draws started removing the winner from the list.
      names: names.filter((name) => !binned.has(name)),
      confirmed: parsed.confirmed === true,
      drawn,
      winner:
        parsed.winner && typeof parsed.winner.name === 'string' ? parsed.winner : null,
    }
  } catch {
    raffle = { names: [], confirmed: false, drawn: [], winner: null }
  }
  return raffle
}

function saveRaffle() {
  const snapshot = JSON.stringify(raffle, null, 2)
  raffleWrite = raffleWrite
    .then(async () => {
      await fs.mkdir(uploadsDir, { recursive: true })
      await fs.writeFile(rafflePath, snapshot)
    })
    .catch((error) => console.error('[raffle] could not save:', error))
  return raffleWrite
}

function publicRaffle() {
  const { names, confirmed, drawn, winner } = raffle
  return { names, confirmed, drawn, winner }
}

function publishRaffle() {
  broadcast({ type: 'raffle', raffle: publicRaffle() })
}

/* ------------------------------- realtime ------------------------------- */

// Each open stream is paired with the browser that opened it, so every client
// can be told which photos are its own.
const clients = new Map()

/**
 * Photos keep their owner on disk but only reveal whether it is yours.
 * Older photos, saved before owners were recorded, belong to nobody and so are
 * removable from no device.
 */
function publicPhoto(photo, owner) {
  const { owner: photoOwner, ...rest } = photo
  return { ...rest, mine: Boolean(photoOwner) && photoOwner === owner }
}

/** The device token sent with uploads and deletes; empty for anonymous calls. */
function ownerOf(req, url) {
  const header = req.headers['x-photo-owner']
  const value = Array.isArray(header) ? header[0] : header
  return String(value || url.searchParams.get('owner') || '').slice(0, 100)
}

function shape(message, owner) {
  if (message.type === 'photos') {
    return { ...message, photos: message.photos.map((photo) => publicPhoto(photo, owner)) }
  }
  if (message.type === 'added') {
    return { ...message, photo: publicPhoto(message.photo, owner) }
  }
  return message
}

function broadcast(message) {
  for (const [client, owner] of clients) {
    client.write(`data: ${JSON.stringify(shape(message, owner))}\n\n`)
  }
}

/* -------------------------------- helpers -------------------------------- */

const json = (res, status, body) => {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0

    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_UPLOAD_BYTES) {
        reject(new Error('That file is too large (25 MB max).'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

/* --------------------------------- API ---------------------------------- */

/** Reads a small JSON body; `null` means it was not valid JSON. */
async function readJsonBody(req) {
  const body = await readBody(req)
  if (!body.length) return {}
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    return null
  }
}

async function setRaffleNames(req, res) {
  const body = await readJsonBody(req)
  if (!body || !Array.isArray(body.names)) {
    json(res, 400, { error: 'Send a list of names.' })
    return
  }

  // Trim, drop blanks, and collapse repeated names so nobody is listed twice.
  const names = []
  const seen = new Set()
  for (const raw of body.names.slice(0, 500)) {
    const name = cleanName(raw)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }

  const state = await loadRaffle()
  state.names = names
  // A different list has to be confirmed again before anyone can be drawn.
  state.confirmed = false
  state.winner = null
  // A drawn name that is typed back into the list leaves the recycle bin.
  state.drawn = state.drawn.filter((name) => !names.includes(name))
  await saveRaffle()
  publishRaffle()
  json(res, 200, { raffle: publicRaffle() })
}

async function confirmRaffle(req, res) {
  const state = await loadRaffle()
  if (!state.names.length) {
    json(res, 409, { error: 'Add some names first.' })
    return
  }

  state.confirmed = true
  state.winner = null
  // The recycle bin keeps its history; only the active list is confirmed.
  state.drawn = state.drawn.filter((name) => !state.names.includes(name))
  await saveRaffle()
  publishRaffle()
  json(res, 200, { raffle: publicRaffle() })
}

async function drawRaffle(req, res) {
  const state = await loadRaffle()
  if (!state.confirmed) {
    json(res, 409, { error: 'Confirm the name list first.' })
    return
  }

  if (!state.names.length) {
    json(res, 409, { error: 'Everyone has been drawn — restore a name from the recycle bin.' })
    return
  }

  const name = state.names[Math.floor(Math.random() * state.names.length)]
  state.winner = { id: randomUUID(), name, at: Date.now() }
  // The winner leaves the dip until the admin puts them back in the bin.
  state.names = state.names.filter((item) => item !== name)
  state.drawn = [...state.drawn, name]
  await saveRaffle()
  publishRaffle()
  json(res, 200, { raffle: publicRaffle() })
}

async function binRaffleName(req, res) {
  const body = await readJsonBody(req)
  const name = cleanName(body?.name)

  if (!name) {
    json(res, 400, { error: 'Which name should leave the dip?' })
    return
  }

  const state = await loadRaffle()
  if (!state.names.includes(name)) {
    json(res, 409, { error: `${name} is not in the dip.` })
    return
  }

  state.names = state.names.filter((item) => item !== name)
  if (!state.drawn.includes(name)) state.drawn = [...state.drawn, name]
  await saveRaffle()
  publishRaffle()
  json(res, 200, { raffle: publicRaffle() })
}

async function restoreRaffleName(req, res) {
  const body = await readJsonBody(req)
  const name = cleanName(body?.name)

  if (!name) {
    json(res, 400, { error: 'Which name should go back in?' })
    return
  }

  const state = await loadRaffle()
  if (!state.drawn.includes(name)) {
    json(res, 409, { error: `${name} was not in the recycle bin.` })
    return
  }

  state.drawn = state.drawn.filter((item) => item !== name)
  if (!state.names.includes(name)) state.names.push(name)
  await saveRaffle()
  publishRaffle()
  json(res, 200, { raffle: publicRaffle() })
}

async function resetRaffle(req, res) {
  const body = (await readJsonBody(req)) ?? {}
  const state = await loadRaffle()

  state.winner = null
  if (body.newRound === true) {
    // Everyone goes back into the dip and the bin starts empty again.
    state.names = [...new Set([...state.names, ...state.drawn])]
    state.drawn = []
  }

  await saveRaffle()
  publishRaffle()
  json(res, 200, { raffle: publicRaffle() })
}

async function uploadPhoto(req, res, url) {
  const type = String(req.headers['content-type'] ?? '')
  if (!type.startsWith('image/')) {
    json(res, 415, { error: 'Only image files can be added.' })
    return
  }

  const owner = ownerOf(req, url)
  const body = await readBody(req)
  // Every upload from the page is a JPEG produced by the canvas compressor.
  if (body.length < 4 || body[0] !== 0xff || body[1] !== 0xd8) {
    json(res, 415, { error: 'That image could not be read.' })
    return
  }

  const id = randomUUID()
  await fs.mkdir(uploadsDir, { recursive: true })
  await fs.writeFile(path.join(uploadsDir, `${id}.jpg`), body)

  const photo = {
    id,
    name: (url.searchParams.get('name') || 'Photo').slice(0, 120),
    url: `/photos/${id}.jpg`,
    addedAt: Date.now(),
    width: Number(url.searchParams.get('w')) || null,
    height: Number(url.searchParams.get('h')) || null,
    bytes: body.length,
    owner,
  }

  const photos = await loadManifest()
  photos.push(photo)
  await saveManifest()
  broadcast({ type: 'added', photo })

  json(res, 201, { photo: publicPhoto(photo, owner) })
}

async function deletePhoto(req, res, url, id) {
  const owner = ownerOf(req, url)
  const photos = await loadManifest()
  const photo = photos.find((item) => item.id === id)

  if (!photo) {
    json(res, 200, { ok: true })
    return
  }

  // A photo belongs to the device that uploaded it; everyone else can look.
  if (photo.owner && photo.owner !== owner) {
    json(res, 403, { error: 'You can only remove photos you added.' })
    return
  }

  manifest = photos.filter((item) => item.id !== id)
  await saveManifest()
  await fs.unlink(path.join(uploadsDir, `${id}.jpg`)).catch(() => {})
  broadcast({ type: 'removed', id })
  json(res, 200, { ok: true })
}

/** Only the caller's own photos; other devices keep theirs. */
async function clearPhotos(req, res, url) {
  const owner = ownerOf(req, url)
  const photos = await loadManifest()
  const removable = photos.filter((photo) => Boolean(photo.owner) && photo.owner === owner)

  if (!removable.length) {
    json(res, 200, { ok: true, removed: 0 })
    return
  }

  manifest = photos.filter((photo) => !removable.includes(photo))
  await saveManifest()

  await Promise.all(
    removable.map((photo) =>
      fs.unlink(path.join(uploadsDir, `${photo.id}.jpg`)).catch(() => {}),
    ),
  )
  for (const photo of removable) broadcast({ type: 'removed', id: photo.id })

  json(res, 200, { ok: true, removed: removable.length })
}

async function streamEvents(req, res, url) {
  const owner = ownerOf(req, url)
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write(': connected\n\n')

  const photos = await loadManifest()
  res.write(`data: ${JSON.stringify(shape({ type: 'photos', photos }, owner))}\n\n`)

  const currentRaffle = await loadRaffle()
  res.write(`data: ${JSON.stringify({ type: 'raffle', raffle: currentRaffle })}\n\n`)

  clients.set(res, owner)
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000)

  req.on('close', () => {
    clearInterval(heartbeat)
    clients.delete(res)
  })
}

/* ------------------------------- static -------------------------------- */

async function serveUpload(res, file) {
  const safe = path.basename(file)
  const full = path.join(uploadsDir, safe)
  const stat = await fs.stat(full).catch(() => null)

  if (!stat?.isFile()) {
    res.writeHead(404).end('Not found')
    return
  }

  res.writeHead(200, {
    'Content-Type': MIME[path.extname(full)] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    // Filenames are UUIDs, so a file never changes once written.
    'Cache-Control': 'public, max-age=31536000, immutable',
  })
  createReadStream(full).pipe(res)
}

async function serveDist(req, res, pathname) {
  const relative = decodeURIComponent(pathname).replace(/^\/+/, '')
  const candidate = path.join(distDir, relative)
  const inside = candidate.startsWith(distDir)

  let file = null
  let stat = null

  if (inside && relative) {
    const candidateStat = await fs.stat(candidate).catch(() => null)
    if (candidateStat?.isFile()) {
      file = candidate
      stat = candidateStat
    }
  }

  if (!file) {
    const index = path.join(distDir, 'index.html')
    const indexStat = await fs.stat(index).catch(() => null)
    if (!indexStat) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('No build found. Run "npm run build" first, or "npm run dev".')
      return
    }
    file = index
    stat = indexStat
  }

  const ext = path.extname(file)
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  })
  createReadStream(file).pipe(res)
}

/* -------------------------------- router -------------------------------- */

async function handle(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const pathname = url.pathname

  if (pathname === '/api/photos') {
    if (req.method === 'GET') {
      const owner = ownerOf(req, url)
      const photos = (await loadManifest()).map((photo) => publicPhoto(photo, owner))
      json(res, 200, { photos })
      return
    }
    if (req.method === 'POST') {
      await uploadPhoto(req, res, url)
      return
    }
    if (req.method === 'DELETE') {
      await clearPhotos(req, res, url)
      return
    }
    json(res, 405, { error: 'Method not allowed' })
    return
  }

  if (pathname.startsWith('/api/photos/') && req.method === 'DELETE') {
    await deletePhoto(
      req,
      res,
      url,
      decodeURIComponent(pathname.slice('/api/photos/'.length)),
    )
    return
  }

  if (pathname === '/api/raffle') {
    if (req.method === 'GET') {
      await loadRaffle()
      json(res, 200, { raffle: publicRaffle() })
      return
    }
    if (req.method === 'PUT') {
      await setRaffleNames(req, res)
      return
    }
    json(res, 405, { error: 'Method not allowed' })
    return
  }

  if (pathname === '/api/raffle/confirm' && req.method === 'POST') {
    await confirmRaffle(req, res)
    return
  }

  if (pathname === '/api/raffle/draw' && req.method === 'POST') {
    await drawRaffle(req, res)
    return
  }

  if (pathname === '/api/raffle/bin' && req.method === 'POST') {
    await binRaffleName(req, res)
    return
  }

  if (pathname === '/api/raffle/restore' && req.method === 'POST') {
    await restoreRaffleName(req, res)
    return
  }

  if (pathname === '/api/raffle/reset' && req.method === 'POST') {
    await resetRaffle(req, res)
    return
  }

  if (pathname === '/api/events') {
    await streamEvents(req, res, url)
    return
  }

  if (pathname.startsWith('/photos/')) {
    await serveUpload(res, decodeURIComponent(pathname.slice('/photos/'.length)))
    return
  }

  if (pathname.startsWith('/api/')) {
    json(res, 404, { error: 'Not found' })
    return
  }

  if (vite) {
    vite.middlewares(req, res)
    return
  }

  await serveDist(req, res, pathname)
}

/* --------------------------------- boot --------------------------------- */

let vite = null

const httpServer = createHttpServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error('[server]', error)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Something went wrong on the photo server.')
    }
  })
})

if (!isProd) {
  const { createServer } = await import('vite')
  vite = await createServer({
    root,
    appType: 'spa',
    server: { middlewareMode: true },
  })
}

httpServer.listen(port, () => {
  console.log(`\n  Liwanag ng Pasko — Christmas Go LG 2026`)
  console.log(`  display : http://localhost:${port}/`)
  console.log(`  upload  : http://localhost:${port}/user`)
  console.log(`  admin   : http://localhost:${port}/admin\n`)
})
