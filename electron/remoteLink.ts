// ── The tablet link, main-process side: start/stop the server, pass messages ──
// The renderer owns the truth and encodes it; this only carries strings between
// the page and the server, remembers the key and port (so a home-screen icon
// keeps working), and keeps Orfeo's clock running while a device follows it
// (a minimised or covered window otherwise slows its frames down).
import { app, ipcMain, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { networkInterfaces } from 'node:os'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRemoteServer, type RemoteServer, type RemoteDevice } from './remoteServer'
import { pickAddresses } from './remoteAddress'
import { cleanPin, newPin } from '../src/remote/pin'

const DEFAULT_PORT = 47613

interface Saved { key: string; port: number; pin: string }

const savedPath = () => join(app.getPath('userData'), 'orfeo-remote.json')
function loadSaved(): Saved {
  try {
    const s = JSON.parse(readFileSync(savedPath(), 'utf8'))
    if (typeof s.key === 'string' && s.key.length >= 16 && Number.isInteger(s.port)) return { ...s, pin: cleanPin(String(s.pin ?? '')) ?? newPin() }
  } catch {}
  return { key: newKey(), port: DEFAULT_PORT, pin: newPin() }
}
function save(s: Saved) { try { writeFileSync(savedPath(), JSON.stringify(s)) } catch {} }
const newKey = () => randomBytes(12).toString('base64url')

export type { RemoteStatus } from '../src/remote/protocol'
import type { RemoteStatus } from '../src/remote/protocol'

export function registerRemoteLink(getWin: () => BrowserWindow | null): { stop: () => Promise<void> } {
  let saved = loadSaved()
  let server: RemoteServer | null = null
  let devices: RemoteDevice[] = []
  let error: string | undefined

  const send = (ch: string, ...args: unknown[]) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send(ch, ...args) }
  // frames (and so the song's clock) keep going while anything follows Orfeo; never on a closed window
  const throttle = (on: boolean) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.setBackgroundThrottling(on) }
  const status = (): RemoteStatus => ({
    on: !!server, port: saved.port, key: saved.key, pin: saved.pin, devices, error,
    addresses: pickAddresses(networkInterfaces()),
  })

  async function start(): Promise<RemoteStatus> {
    if (server) return status()
    error = undefined
    const make = (port: number) => createRemoteServer({
      key: saved.key, pin: saved.pin, port,
      pageRoot: join(__dirname, '../renderer'),
      devUrl: process.env['ELECTRON_RENDERER_URL'] || undefined,
      onAction: (a) => send('remote:action', a),
      onDevices: (d) => {
        devices = d
        throttle(d.length === 0)
        send('remote:devices', d)
      },
      onJoin: () => send('remote:join'),
    })
    // the saved port first (so a home-screen icon keeps working), else any free one, then remember it
    for (const port of [saved.port, 0]) {
      const s = make(port)
      try {
        const got = await s.start()
        server = s
        if (got !== saved.port) { saved = { ...saved, port: got }; save(saved) }
        else save(saved)
        return status()
      } catch (e) { error = String((e as Error)?.message ?? e) }
    }
    return status()
  }

  async function stop(): Promise<void> {
    const s = server
    server = null
    await s?.stop()
    throttle(true)
  }

  ipcMain.handle('remote:start', () => start())
  ipcMain.handle('remote:stop', async () => { await stop(); return status() })
  ipcMain.handle('remote:status', () => status())
  // Reconnect: every device drops and picks up again (same key, same port)
  ipcMain.handle('remote:restart', async () => { await stop(); return start() })
  // Forget connected devices: a new key; the old code stops working
  ipcMain.handle('remote:forget', () => {
    saved = { ...saved, key: newKey(), pin: newPin() }
    save(saved)
    server?.setKey(saved.key, saved.pin)
    return status()
  })
  // Dev Tools: the tablet page in a plain window here (no Orfeo bridge, like a real tablet)
  ipcMain.handle('remote:testWindow', (_e, look: unknown) => {
    if (!server || (look !== 'tablet' && look !== 'phone')) return false
    const [width, height] = look === 'phone' ? [390, 844] : [1024, 768]
    // a child of Orfeo's window: it closes with Orfeo, so it never keeps Orfeo running
    const main = getWin()
    const w = new BrowserWindow({ parent: main && !main.isDestroyed() ? main : undefined, width, height, title: `Orfeo test ${look}`, autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true } })
    void w.loadURL(`http://127.0.0.1:${saved.port}/?k=${encodeURIComponent(saved.key)}&dev=1`)
    return true
  })
  ipcMain.on('remote:broadcast', (_e, json: string) => { if (typeof json === 'string') server?.broadcast(json) })
  ipcMain.on('remote:song', (_e, json: string) => { if (typeof json === 'string') server?.setSong(json) })

  return { stop }
}
