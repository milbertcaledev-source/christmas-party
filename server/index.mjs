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

/* ------------------------------- realtime ------------------------------- */

const clients = new Set()

function broadcast(message) {
  const payload = `data: ${JSON.stringify(message)}\n\n`
  for (const client of clients) client.write(payload)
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

async function uploadPhoto(req, res, url) {
  const type = String(req.headers['content-type'] ?? '')
  if (!type.startsWith('image/')) {
    json(res, 415, { error: 'Only image files can be added.' })
    return
  }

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
  }

  const photos = await loadManifest()
  photos.push(photo)
  await saveManifest()
  broadcast({ type: 'added', photo })

  json(res, 201, { photo })
}

async function deletePhoto(res, id) {
  const photos = await loadManifest()
  const next = photos.filter((photo) => photo.id !== id)
  if (next.length !== photos.length) {
    manifest = next
    await saveManifest()
    await fs.unlink(path.join(uploadsDir, `${id}.jpg`)).catch(() => {})
    broadcast({ type: 'removed', id })
  }
  json(res, 200, { ok: true })
}

async function clearPhotos(res) {
  manifest = []
  await saveManifest()
  const files = await fs.readdir(uploadsDir).catch(() => [])
  await Promise.all(
    files
      .filter((file) => file.endsWith('.jpg'))
      .map((file) => fs.unlink(path.join(uploadsDir, file)).catch(() => {})),
  )
  broadcast({ type: 'photos', photos: [] })
  json(res, 200, { ok: true })
}

async function streamEvents(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write(': connected\n\n')

  const photos = await loadManifest()
  res.write(`data: ${JSON.stringify({ type: 'photos', photos })}\n\n`)

  clients.add(res)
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
      json(res, 200, { photos: await loadManifest() })
      return
    }
    if (req.method === 'POST') {
      await uploadPhoto(req, res, url)
      return
    }
    if (req.method === 'DELETE') {
      await clearPhotos(res)
      return
    }
    json(res, 405, { error: 'Method not allowed' })
    return
  }

  if (pathname.startsWith('/api/photos/') && req.method === 'DELETE') {
    await deletePhoto(res, decodeURIComponent(pathname.slice('/api/photos/'.length)))
    return
  }

  if (pathname === '/api/events') {
    await streamEvents(req, res)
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
  console.log(`  upload  : http://localhost:${port}/user\n`)
})
