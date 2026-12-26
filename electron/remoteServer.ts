// ── The tablet link's server: a small web server on the home network ────────
// Runs only while "Second screen" is on. Serves the tablet page, a live
// stream of what the computer shows (server-sent events), the song, the time
// (for the tablet's clock), and takes button presses. Everything but the page's
// own files needs the key from the code; without it: 403 and nothing else. The page
// itself loads without the key (it is only the app's code, and a home-screen icon
// opens it without one: the page keeps the key from the first scan).
// Payloads are opaque strings here; the renderer encodes and decodes them.
import http from 'node:http'
import net from 'node:net'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { join, normalize, extname, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { cleanPin } from '../src/remote/pin'
import { cleanName, deviceLabel } from '../src/remote/deviceName'

export interface RemoteDevice { id: string; label: string; since: number }

export interface RemoteServerOptions {
  key: string
  /** the six numbers to type instead of scanning (src/remote/pin.ts) */
  pin: string
  /** how long typing waits after five wrong tries (default a minute) */
  pairLockMs?: number
  host?: string
  port: number                 // 0 = any free port
  /** folder with remote.html and assets/ (the built renderer) */
  pageRoot?: string
  /** dev mode: the Vite dev server to fetch the page and its modules from */
  devUrl?: string
  onAction: (action: unknown) => void
  onDevices: (devices: RemoteDevice[]) => void
  /** a device connected: send it the whole picture */
  onJoin: () => void
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
  '.sf2': 'application/octet-stream', '.ico': 'image/x-icon',
}
const MAX_BODY = 64 * 1024

export function createRemoteServer(opts: RemoteServerOptions) {
  let key = opts.key
  let pin = opts.pin
  // five wrong tries in a row and typing waits a while: a million codes can't be guessed that way
  let wrongTries = 0
  let pairLockedUntil = 0
  let song = 'null'
  let songGz: Buffer | null = null
  const clients = new Map<string, { res: http.ServerResponse; device: RemoteDevice; known: string }>()   // known: its name from the browser
  let server: http.Server | null = null
  let ping: ReturnType<typeof setInterval> | null = null
  /** every open connection, so stopping never waits on one left open (a live-reload socket, a sleeping tablet) */
  const sockets = new Set<net.Socket>()

  const listDevices = () => [...clients.values()].map((c) => c.device)
  /** a device shows its own name too */
  const tellName = (id: string) => { const c = clients.get(id); c?.res.write(`data: ${JSON.stringify({ t: 'you', name: c.device.label })}\n\n`) }
  const keyOk = (url: URL) => url.searchParams.get('k') === key

  /** a file, whole or the piece asked for (an iPad plays a video only when it gets pieces) */
  function sendFile(req: http.IncomingMessage, res: http.ServerResponse, file: string) {
    const size = statSync(file).size
    const head = { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' }
    let start = 0, end = size - 1
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), size - 1) }
      else start = Math.max(0, size - Number(range[2]))   // the last N bytes
      if (start > end || start >= size) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end() }
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
    } else res.writeHead(200, { ...head, 'content-length': size })
    const rs = createReadStream(file, { start, end })
    rs.on('error', () => res.destroy())   // the file went away mid-way (an update): end this answer, nothing else
    rs.pipe(res)
  }

  /** dev mode: pass the request through to the Vite dev server */
  function proxy(req: http.IncomingMessage, res: http.ServerResponse, path: string) {
    const target = new URL(path, opts.devUrl)
    const headers: Record<string, string> = { accept: String(req.headers.accept ?? '*/*') }
    if (req.headers.range) headers.range = String(req.headers.range)   // the keep-awake video, in pieces
    const up = http.request(target, { method: 'GET', headers }, (r) => {
      const out: Record<string, string> = { 'content-type': String(r.headers['content-type'] ?? 'application/octet-stream'), 'cache-control': 'no-cache' }
      for (const h of ['content-range', 'accept-ranges', 'content-length']) if (r.headers[h]) out[h] = String(r.headers[h])
      res.writeHead(r.statusCode ?? 502, out)
      r.pipe(res)
    })
    up.on('error', () => { res.writeHead(502); res.end() })
    up.end()
  }

  /** a file inside pageRoot only: no climbing out with ../ */
  function inRoot(rel: string): string | null {
    if (!opts.pageRoot) return null
    const root = normalize(opts.pageRoot + sep)
    const full = normalize(join(opts.pageRoot, rel))
    return full.startsWith(root) && existsSync(full) && statSync(full).isFile() ? full : null
  }

  // anything on the home network can send anything: a broken request gets an answer, never
  // an error that would stop Orfeo itself
  function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    try { route(req, res) } catch {
      if (!res.headersSent) { res.writeHead(400, { 'content-type': 'text/plain' }); res.end() } else res.destroy()
    }
  }

  function route(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x')
    const path = decodeURIComponent(url.pathname)
    const deny = () => { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('Scan the code on Orfeo again.') }

    // the page itself (no song, no control: those need the key)
    if (path === '/' || path === '/remote.html') {
      if (opts.devUrl) return proxy(req, res, '/remote.html')
      const f = inRoot('remote.html')
      return f ? sendFile(req, res, f) : (res.writeHead(404), res.end())
    }

    if (path === '/events') {
      if (!keyOk(url)) return deny()
      const id = url.searchParams.get('id') || Math.random().toString(36).slice(2)
      clients.get(id)?.res.end()
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' })
      res.write(': hello\n\n')
      const known = deviceLabel(String(req.headers['user-agent'] ?? ''), url.searchParams.get('touch') === '1')
      const device = { id, label: cleanName(url.searchParams.get('name') ?? '') || known, since: Date.now() }
      clients.set(id, { res, device, known })
      tellName(id)
      req.on('close', () => {
        if (clients.get(id)?.res === res) { clients.delete(id); opts.onDevices(listDevices()) }
      })
      opts.onDevices(listDevices())
      opts.onJoin()
      return
    }

    // typed instead of scanned: the six numbers → the key
    if (path === '/pair') {
      const now = Date.now()
      if (now < pairLockedUntil) { res.writeHead(429, { 'content-type': 'text/plain' }); return res.end() }
      const typed = cleanPin(url.searchParams.get('pin') ?? '')
      if (typed && typed === pin) {
        wrongTries = 0
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        return res.end(JSON.stringify({ key }))
      }
      if (++wrongTries >= 5) { wrongTries = 0; pairLockedUntil = now + (opts.pairLockMs ?? 60_000) }
      return deny()
    }

    // renamed on the device; an empty name goes back to what the browser says
    if (path === '/name' && req.method === 'POST') {
      req.resume()
      if (!keyOk(url)) return deny()
      const id = url.searchParams.get('id') ?? '', c = clients.get(id)
      if (!c) { res.writeHead(404); return res.end() }
      c.device = { ...c.device, label: cleanName(url.searchParams.get('name') ?? '') || c.known }
      tellName(id)
      opts.onDevices(listDevices())
      res.writeHead(204); return res.end()
    }

    if (path === '/time') {
      if (!keyOk(url)) return deny()
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      return res.end(JSON.stringify({ at: Date.now() }))
    }

    if (path === '/song') {
      if (!keyOk(url)) return deny()
      const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))
      if (gz) {
        songGz ??= gzipSync(song)
        res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'no-store' })
        return res.end(songGz)
      }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      return res.end(song)
    }

    if (path === '/act' && req.method === 'POST') {
      if (!keyOk(url)) { req.resume(); return deny() }
      let body = '', size = 0, tooBig = false
      req.setEncoding('utf8')
      req.on('data', (c: string) => { size += c.length; if (size > MAX_BODY) tooBig = true; else body += c })
      req.on('end', () => {
        if (tooBig) { res.writeHead(413); return res.end() }
        let action: unknown
        try { action = JSON.parse(body) } catch { res.writeHead(400); return res.end() }
        opts.onAction(action)
        res.writeHead(204); res.end()
      })
      return
    }

    // the page's own files (scripts, styles, fonts, icons): no key, like any web page's assets
    if (opts.devUrl && path !== '/index.html') return proxy(req, res, url.pathname + url.search)
    if (path === '/index.html') { res.writeHead(404); return res.end() }
    const f = inRoot(path.replace(/^\/+/, ''))
    if (f) return sendFile(req, res, f)
    res.writeHead(404); res.end()
  }

  return {
    start(): Promise<number> {
      return new Promise((resolve, reject) => {
        const s = http.createServer(handle)
        s.on('error', reject)
        s.on('connection', (sock) => { sockets.add(sock); sock.on('close', () => sockets.delete(sock)) })
        // dev mode: Vite's live-reload connection goes through too (without it the
        // page would keep reloading, looking for its dev server)
        if (opts.devUrl) s.on('upgrade', (req, socket, head) => {
          const dev = new URL(opts.devUrl!)
          const up = net.connect(Number(dev.port) || 80, dev.hostname, () => {
            up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${k === 'host' ? dev.host : v}`).join('\r\n') + '\r\n\r\n')
            if (head?.length) up.write(head)
            up.pipe(socket); socket.pipe(up)
          })
          up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy())
        })
        s.listen(opts.port, opts.host ?? '0.0.0.0', () => {
          server = s
          ping = setInterval(() => { for (const c of clients.values()) c.res.write(': ping\n\n') }, 15_000)
          resolve((s.address() as { port: number }).port)
        })
      })
    },
    stop(): Promise<void> {
      if (ping) clearInterval(ping)
      ping = null
      for (const c of clients.values()) c.res.end()
      clients.clear()
      opts.onDevices([])
      const s = server
      server = null
      for (const sock of sockets) sock.destroy()
      sockets.clear()
      return new Promise((r) => {
        if (!s) return r()
        const done = setTimeout(r, 1000)   // never hang a Reconnect on a stubborn connection
        s.close(() => { clearTimeout(done); r() })
      })
    },
    broadcast(json: string): void {
      const frame = `data: ${json}\n\n`
      for (const c of clients.values()) c.res.write(frame)
    },
    setSong(json: string): void { song = json; songGz = null },
    setKey(k: string, p?: string): void {
      key = k
      if (p) { pin = p; wrongTries = 0; pairLockedUntil = 0 }
      for (const c of clients.values()) c.res.end()
      clients.clear()
      opts.onDevices([])
    },
    devices: listDevices,
  }
}

export type RemoteServer = ReturnType<typeof createRemoteServer>
