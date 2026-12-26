import { cleanName, deviceLabel } from './deviceName'

export function runDeviceNameTest(): number {
  console.group('[device name] self-check')
  let pass = 0, fail = 0
  const is = (got: string, want: string) => { if (got === want) pass++; else { fail++; console.error(`FAIL: "${got}", not "${want}"`) } }
  const android = (m: string, rest = 'Chrome/120.0 Mobile Safari/537.36') => deviceLabel(`Mozilla/5.0 (Linux; Android 14${m}) AppleWebKit/537.36 (KHTML, like Gecko) ${rest}`)
  is(android('; SM-A176B'), 'Samsung Galaxy A17'); is(android('; SM-A175F Build/UP1A.231005.007'), 'Samsung Galaxy A17')
  is(android('; SM-S928B'), 'Samsung Galaxy S24 Ultra'); is(android('; SM-S911B'), 'Samsung Galaxy S23'); is(android('; SM-X710'), 'Samsung Galaxy Tab')
  is(android('; Pixel 8 Pro'), 'Pixel 8 Pro'); is(android('; en-us; Redmi Note 12'), 'Redmi Note 12')
  is(android('; K'), 'Android · Chrome'); is(android('; K', 'SamsungBrowser/25.0 Chrome/121 Mobile Safari/537.36'), 'Android · Samsung Internet')
  is(deviceLabel('Mozilla/5.0 (Android 14; Mobile; rv:125.0) Gecko/125.0 Firefox/125.0'), 'Android · Firefox')
  is(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) CriOS/120 Mobile Safari'), 'iPhone · Chrome')
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15'
  is(deviceLabel(mac), 'Mac · Safari'); is(deviceLabel(mac, true), 'iPad · Safari'); is(deviceLabel(''), 'Browser')
  is(cleanName('  Samsung\n Galaxy\u0000  A17 '), 'Samsung Galaxy A17'); is(cleanName('x'.repeat(99)), 'x'.repeat(40)); is(cleanName('Aleš 🎹'), 'Aleš 🎹'); is(cleanName(' \t '), '')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
