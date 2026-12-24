// ── Which of this computer's addresses goes on the tablet code ─────────────
// Only home-network IPv4 addresses (192.168.x, 10.x, 172.16–31.x). Real
// adapters first, Wi-Fi and Ethernet before the rest; virtual ones (WSL,
// Hyper-V, VPNs, Docker, VirtualBox, VMware) last, since a tablet can't reach them.
import type { NetworkInterfaceInfo } from 'node:os'

export interface PickedAddress { name: string; address: string }

const VIRTUAL = /vethernet|wsl|hyper-v|virtualbox|vmware|vbox|docker|br-|veth|utun|tun|tap|vpn|tailscale|zerotier|hamachi|loopback/i
const REAL = /wi-?fi|wlan|wireless|ethernet|^en\d|^eth\d|^wl/i

function isPrivate(a: string): boolean {
  const [x, y] = a.split('.').map(Number)
  return x === 10 || (x === 192 && y === 168) || (x === 172 && y >= 16 && y <= 31)
}

export function pickAddresses(nets: NodeJS.Dict<NetworkInterfaceInfo[]>): PickedAddress[] {
  const out: (PickedAddress & { rank: number })[] = []
  for (const [name, list] of Object.entries(nets)) {
    for (const n of list ?? []) {
      if (n.internal || n.family !== 'IPv4' || !isPrivate(n.address)) continue
      const rank = VIRTUAL.test(name) ? 2 : REAL.test(name) ? 0 : 1
      out.push({ name, address: n.address, rank })
    }
  }
  // 192.168 is the usual home router; among equals keep that first
  const homeish = (a: string) => (a.startsWith('192.168.') ? 0 : 1)
  out.sort((a, b) => a.rank - b.rank || homeish(a.address) - homeish(b.address))
  return out.map(({ name, address }) => ({ name, address }))
}
