// ── How tall a library folder's box stands, and where (27. 12., the user): room for
// six songs at least, then one row more for every song, up to the whole height over
// the piano roll; from there on the songs scroll. ──
export const FOLDER_MIN_ROWS = 6
/** Under the last song: the rounded corner, and the thicker border of selected rows */
export const FOLDER_FOOT = 4

export function folderBoxHeight(count: number, rowH: number, headerH: number, room: number): number {
  return Math.min(room, headerH + Math.max(FOLDER_MIN_ROWS, count) * rowH + FOLDER_FOOT)
}

/** At the top of the room; lower only when the pointer would miss the folder's row
 *  (`mid`), never past the bottom. `edge`: how near a corner the pointer may stand. */
export function folderBoxTop(roomTop: number, room: number, height: number, mid: number, edge: number): number {
  const lowest = roomTop + room - height
  return Math.max(roomTop, Math.min(lowest, mid - height + edge))
}
