import { posix } from 'node:path'
import { freshLaunch, dataHome } from './freshLaunch'

export function runFreshLaunchTest(): number {
  console.group('[freshLaunch] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const j = posix.join

  const portable = freshLaunch({ isPackaged: true, execPath: '/tmp/x1/Orfeo.exe', appPath: '/tmp/x1/resources/app.asar', portableFile: '/d/Orfeo-portable.exe' }, j)
  check(portable.command === '/d/Orfeo-portable.exe', 'portable: the portable .exe again, never the unpacked copy that gets deleted')
  const installed = freshLaunch({ isPackaged: true, execPath: '/p/Orfeo/Orfeo.exe', appPath: '/p/Orfeo/resources/app.asar' }, j)
  check(installed.command === '/p/Orfeo/Orfeo.exe' && installed.args.length === 0, 'installed: Orfeo.exe from the install folder')
  const dev = freshLaunch({ isPackaged: false, execPath: '/e/electron.exe', appPath: '/e/Orfeo', nodePath: '/n/node.exe', debugPort: '9446' }, j)
  check(dev.command === '/n/node.exe' && dev.args[0] === '/e/Orfeo/node_modules/electron-vite/bin/electron-vite.js' && dev.args.includes('--remoteDebuggingPort=9446') && dev.hidden,
    'npm run dev: its own electron-vite, hidden, debug port passed on')

  check(dataHome({ ORFEO_FRESH_HOME: '/t/fresh', PORTABLE_EXECUTABLE_DIR: '/d' }) === '/t/fresh', 'a fresh Orfeo keeps its own memory even when the portable launcher sets its folder')
  check(dataHome({ PORTABLE_EXECUTABLE_DIR: '/d' }) === '/d', 'portable copy: beside the .exe')
  check(dataHome({}) === null, 'installed: the system folder')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
