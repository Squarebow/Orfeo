import http from 'node:http'
import net from 'node:net'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRemoteServer } from './remoteServer'
import { pickAddresses } from './remoteAddress'

function get(port: number, path: string): Promise<{ status: number; body: string; type: string }> {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path }, (r) => {
      let body = ''; r.setEncoding('utf8'); r.on('data', (c) => body += c)
      r.on('end', () => res({ status: r.statusCode ?? 0, body, type: String(r.headers['content-type'] ?? '') }))
    }).on('error', rej)
  })
}
function post(port: number, path: string, data: string): Promise<number> {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port, path, method: 'POST', headers: { 'content-type': 'application/json' } }, (x) => { x.resume(); x.on('end', () => res(x.statusCode ?? 0)) })
    r.on('error', rej); r.end(data)
  })
}
/** Open the live stream and collect its messages until `n` arrive. */
function stream(port: number, path: string, n: number): Promise<{ msgs: string[]; close: () => void }> {
  return new Promise((res, rej) => {
    const msgs: string[] = []
    const req = http.get({ host: '127.0.0.1', port, path, headers: { 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/605.1' } }, (r) => {
      let buf = ''; r.setEncoding('utf8')
      r.on('data', (c) => {
        buf += c
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2)
          const line = block.split('\n').find((l) => l.startsWith('data: '))
          if (line) msgs.push(line.slice(6))
          if (msgs.length >= n) res({ msgs, close: () => req.destroy() })
        }
      })
    })
    req.on('error', (e) => { if (msgs.length < n) rej(e) })
  })
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** a request line exactly as written (a browser or a scanner may send anything) */
function raw(port: number, line: string): Promise<string> {
  return new Promise((res) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`${line}\r\nHost: x\r\nConnection: close\r\n\r\n`))
    let out = ''; s.setEncoding('utf8'); s.on('data', (c) => out += c)
    s.on('end', () => res(out.split('\r\n')[0])); s.on('error', () => res('error'))
    setTimeout(() => { s.destroy(); res(out.split('\r\n')[0] || 'no answer') }, 1500)
  })
}
function getRange(port: number, path: string, range: string): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path, headers: { range } }, (r) => {
      let body = ''; r.setEncoding('latin1'); r.on('data', (c) => body += c)
      r.on('end', () => res({ status: r.statusCode ?? 0, body, headers: r.headers }))
    }).on('error', rej)
  })
}

export async function runRemoteServerTest(): Promise<number> {
  console.group('[remote server] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // ── the address on the code: the real home network, not virtual adapters ──
  const nets = {
    'vEthernet (WSL)': [{ address: '172.28.16.1', family: 'IPv4', internal: false }],
    'Loopback': [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    'Wi-Fi': [{ address: 'fe80::1', family: 'IPv6', internal: false }, { address: '192.168.1.23', family: 'IPv4', internal: false }],
    'Ethernet 2': [{ address: '10.0.0.5', family: 'IPv4', internal: false }],
    'Public': [{ address: '85.10.1.1', family: 'IPv4', internal: false }],
  } as any
  const picked = pickAddresses(nets)
  check(picked[0]?.address === '192.168.1.23', `home Wi-Fi first, got ${picked[0]?.address}`)
  check(!picked.some((a) => a.address === '127.0.0.1' || a.address === '85.10.1.1' || a.address.includes(':')), 'no loopback, public or IPv6')
  check(picked[picked.length - 1].address === '172.28.16.1', 'virtual adapters last')

  // ── the server ────────────────────────────────────────────────────────────
  const root = mkdtempSync(join(tmpdir(), 'orfeo-remote-'))
  writeFileSync(join(root, 'remote.html'), '<!doctype html><p>tablet</p>')
  mkdirSync(join(root, 'assets')); writeFileSync(join(root, 'assets', 'a.js'), 'x=1')
  writeFileSync(join(root, 'index.html'), 'computer page')
  writeFileSync(join(root, 'awake.mp4'), '0123456789')
  const actions: unknown[] = []
  const counts: number[] = []
  let joined = 0
  const srv = createRemoteServer({
    key: 'k123', pin: '482917', pairLockMs: 300, host: '127.0.0.1', port: 0, pageRoot: root,
    onAction: (a) => actions.push(a),
    onDevices: (d) => counts.push(d.length),
    onJoin: () => joined++,
  })
  const port = await srv.start()
  try {
    // watch-out 5: no key, or the wrong one → refused, nothing shown
    check((await get(port, '/')).status === 200, 'the page alone loads (home-screen icon); it keeps the key itself')
    check((await get(port, '/time?k=nope')).status === 403, 'clock with an old key → 403')
    check((await get(port, '/events?k=nope')).status === 403, 'live stream with an old key → 403')
    check((await post(port, '/act?k=nope', '{"action":"togglePlay"}')) === 403 && actions.length === 0, 'button press with an old key → 403, nothing done')
    const forbidden = await get(port, '/song?k=nope')
    check(forbidden.status === 403 && !forbidden.body.includes('notes'), 'song with an old key → 403, no song')

    const page = await get(port, '/?k=k123')
    check(page.status === 200 && page.body.includes('tablet') && page.type.includes('text/html'), 'page with the key → the tablet page')
    check((await get(port, '/assets/a.js')).status === 200, 'assets need no key (the page loads them)')
    check((await get(port, '/assets/../index.html')).status === 404, 'no climbing out of the assets folder')
    check((await get(port, '/index.html?k=k123')).status === 404, 'the computer’s own page is never served')

    // typed instead of scanned: the six numbers give the device the key
    const paired = await get(port, '/pair?pin=482%20917')
    check(paired.status === 200 && JSON.parse(paired.body).key === 'k123', `the right numbers → the key, got ${paired.status}`)
    check((await get(port, '/pair?pin=111111')).status === 403, 'wrong numbers → refused')
    check(!(await get(port, '/pair?pin=111111')).body.includes('k123'), 'and no key in the answer')
    for (let i = 0; i < 4; i++) await get(port, '/pair?pin=222222')   // five wrong in a row
    check((await get(port, '/pair?pin=482917')).status === 429, 'after five wrong tries even the right numbers wait')
    await wait(350)
    check((await get(port, '/pair?pin=482917')).status === 200, 'after the wait the right numbers work again')
    check((await get(port, '/pair')).status === 403, 'no numbers → refused')

    // anything on the network may send a broken address: answered, never a crash
    check((await raw(port, 'GET /%ZZ HTTP/1.1')).includes('400'), 'a broken %-code → 400')
    check((await raw(port, 'GET //[ HTTP/1.1')).includes('400'), 'an address that is no address → 400')
    check((await get(port, '/time?k=k123')).status === 200, 'and the server still answers afterwards')

    // the keep-awake video: an iPad asks for it in pieces (Range) and needs exactly those bytes
    const part = await getRange(port, '/awake.mp4', 'bytes=0-1')
    check(part.status === 206 && part.body === '01' && part.headers['content-range'] === 'bytes 0-1/10', `first two bytes → 206, got ${part.status} ${part.headers['content-range']}`)
    const rest = await getRange(port, '/awake.mp4', 'bytes=4-')
    check(rest.status === 206 && rest.body === '456789', 'from byte 4 to the end')
    check((await getRange(port, '/awake.mp4', 'bytes=50-60')).status === 416, 'past the end → 416')
    check((await get(port, '/awake.mp4')).body === '0123456789', 'no Range → the whole file')

    const t = await get(port, '/time?k=k123')
    check(t.status === 200 && typeof JSON.parse(t.body).at === 'number', 'clock answer')

    // live stream: messages arrive; the device shows up; a newcomer asks for everything
    const s = stream(port, '/events?k=k123&id=dev1', 4)
    await wait(80)
    check(counts[counts.length - 1] === 1 && joined === 1, 'device listed, computer asked for a full picture')
    check(srv.devices()[0]?.label === 'iPad · Safari', 'device label from the browser')
    // renamed on the device: it hears its name back, and so does Orfeo
    check((await post(port, '/name?k=nope&id=dev1&name=X', '')) === 403 && srv.devices()[0]?.label === 'iPad · Safari', 'rename with an old key → refused')
    check((await post(port, '/name?k=k123&id=nobody&name=X', '')) === 404, 'rename of a device that is not here → 404')
    check((await post(port, `/name?k=k123&id=dev1&name=${encodeURIComponent('Aleš’s tablet')}`, '')) === 204 && srv.devices()[0]?.label === 'Aleš’s tablet', 'renamed')
    srv.broadcast('{"t":"clock"}')
    srv.broadcast('{"t":"hit"}')
    const { msgs, close } = await s
    check(msgs[0] === '{"t":"you","name":"iPad · Safari"}' && msgs[1] === '{"t":"you","name":"Aleš’s tablet"}' && msgs[2] === '{"t":"clock"}' && msgs[3] === '{"t":"hit"}', `messages in order, got ${msgs}`)

    // the name kept on the device comes along when it connects; emptied, it's the browser's again
    const again = await stream(port, '/events?k=k123&id=dev3&name=Phone', 1)
    check(srv.devices().find((d) => d.id === 'dev3')?.label === 'Phone', 'connects with its own name')
    await post(port, '/name?k=k123&id=dev3&name=', '')
    check(srv.devices().find((d) => d.id === 'dev3')?.label === 'iPad · Safari', 'name emptied → what the browser says')
    again.close()
    await wait(50)

    srv.setSong('{"notes":[1,2,3]}')
    const song = await get(port, '/song?k=k123')
    check(song.status === 200 && song.body.includes('notes'), 'song served once set')

    // button presses, one at a time, in order (watch-out 4)
    await Promise.all([post(port, '/act?k=k123', '{"action":"togglePlay"}'), post(port, '/act?k=k123', '{"action":"barStart"}')])
    check(actions.length === 2, `two presses arrive, got ${actions.length}`)
    check((await post(port, '/act?k=k123', 'not json')) === 400 && actions.length === 2, 'garbage → 400, nothing done')
    const big = '{"action":"togglePlay","x":"' + 'a'.repeat(70_000) + '"}'
    check((await post(port, '/act?k=k123', big)) === 413, 'oversized press → refused')

    close()
    await wait(80)
    check(counts[counts.length - 1] === 0, 'device leaves the list when it disconnects')

    // forget devices: a new key throws out the old one
    srv.setKey('k456', '135790')
    check((await get(port, '/time?k=k123')).status === 403 && (await get(port, '/time?k=k456')).status === 200, 'new key replaces the old')
    check((await get(port, '/pair?pin=482917')).status === 403, 'the old numbers stop working too')
    check(JSON.parse((await get(port, '/pair?pin=135790')).body).key === 'k456', 'the new numbers give the new key')
    // stopping never hangs on a connection still open (a tablet's live stream)
    const hanging = stream(port, '/events?k=k456&id=dev2', 99).catch(() => null)
    await wait(80)
    const t0 = Date.now()
    await srv.stop()
    check(Date.now() - t0 < 900, `stop with a device still connected is quick, took ${Date.now() - t0} ms`)
    void hanging
  } finally {
    await srv.stop()
  }
  check(await get(port, '/time?k=k456').then(() => false, () => true), 'stopped → nothing listens')

  console.log(`remote server: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
