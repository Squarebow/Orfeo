import { folderBoxHeight, folderBoxTop } from './folderBoxSize'

export function runFolderBoxSizeTest(): number {
  console.group('[folderBoxSize] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const h = (n: number) => folderBoxHeight(n, 37, 39, 576)
  check(h(0) === h(6) && h(1) === h(6), 'none to six songs: room for six')
  check(h(7) === h(6) + 37 && h(8) === h(7) + 37, 'one row more for each song')
  check(h(14) < 576 && h(15) === 576 && h(200) === 576, 'then the whole height, and it scrolls')
  check(folderBoxHeight(1, 37, 39, 120) === 120, 'a low window: never past the room')
  check(folderBoxTop(12, 576, 265, 150, 18) === 12, 'a folder high in the list: at the top')
  check(folderBoxTop(12, 576, 265, 400, 18) === 153, 'lower down: just far enough for the pointer')
  check(folderBoxTop(12, 576, 265, 2000, 18) === 323, 'never past the bottom')
  check(folderBoxTop(12, 576, 576, 400, 18) === 12, 'full height: always at the top')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
