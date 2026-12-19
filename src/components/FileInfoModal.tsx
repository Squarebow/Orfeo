// ── File info — metadata table, change log, and version chain for a library
// file, opened via the Library's right-click context menu. Works on any
// file, not just the loaded one: reads it fresh over IPC rather than
// touching the app's loaded state. Artist/Song are the only editable fields
// (inline, staged locally); Save commits one real rename on disk.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, ArrowLeftRight, ChevronDown, Save, FolderOpen, Timer, Copy, Piano } from 'lucide-react'
import { useStore } from '../store'
import OrfeoMark from './OrfeoMark'
import { DragGrip } from './DragGrip'
import Tooltip from './Tooltip'
import { t } from '../utils/i18n'
import { likelySameSong, matchSongs, SAME_SONG } from '../utils/copyBars'
import { base64ToBytes } from '../utils/foreignFormatImport'
import { parseMidiBuffer } from '../utils/midiParser'
import { MarqueeText } from './MarqueeText'
import { PENCIL_CURSOR } from '../utils/cursors'
import { parseMidiMetadata, buildRenamedFileName, formatKeyOrDash, type MidiFileMetadata } from '../utils/midiMetadata'
import { modalCloseButtonStyle, modalCloseButtonHoverColor, modalCloseButtonIdleColor } from '../utils/modalCloseButtonStyle'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { fileHasLyrics } from '../utils/lyricsCheck'
import { TagPill } from './SettingsPanel/LibraryTags'
import { PracticeProgressSummary } from './Practice/PracticeProgress'
import { PRACTICE_VISIBLE, trySongInPractice, keyboardConnected } from '../practice/practiceMode'
import { Midi } from '@tonejs/midi'
import { arrangedIn } from '../practice/arrangedMark'
import { isOrfeoVersionBase } from '../utils/orfeoVersioning'
import { openSongByPath } from '../utils/queueControl'

interface FileLogEvent { type: string; timestamp: number; summary: string }
interface FileVersion { name: string; path: string; version: number; mtime: number }

// ── 'en-GB' pinned deliberately — this is Orfeo-internal bookkeeping, not
// user-facing content, and a system locale abbreviating "Aug" as "avg." (or
// similar) reads as broken here regardless of the user's actual language. ──
function formatLogDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
function formatLogTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
function formatLogTimestamp(ts: number): string {
  return `${formatLogDate(ts)}\n${formatLogTime(ts)}`
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

interface Props {
  filePath: string
  fileName: string
  onClose: () => void
  onRenamed: (oldPath: string, newPath: string, newName: string) => void
  onRebuildTempo: (filePath: string) => void
  onCopyBars: (filePath: string, source: { bytes: Uint8Array; name: string }) => void
}

// A file with the same notes as this one, and what it knows about its bars
interface OtherVersion { name: string; bytes: Uint8Array; share: number; bars: string }

const readSong = (bytes: Uint8Array, name: string) => parseMidiBuffer(bytes.slice().buffer as ArrayBuffer, name, '')

function describeBars(midi: ReturnType<typeof parseMidiBuffer>): string {
  const sigs = ((midi as any)._timeSigMap ?? []) as { num: number; den: number }[]
  const kinds = [...new Set(sigs.map(s => `${s.num}/${s.den}`))]
  return `${Math.round(midi.bpm)} ${t`bpm`} · ${kinds.join(', ') || '4/4'}`
}

export default function FileInfoModal({ filePath, fileName, onClose, onRenamed, onRebuildTempo, onCopyBars }: Props) {
  const noteNaming   = useStore((s) => s.noteNaming)
  const accidentals  = useStore((s) => s.accidentals)
  const noteEditorActive = useStore((s) => s.noteEditorActive)
  const practiceOn = useStore((s) => s.practiceModeEnabled)

  // ── Copy bars: other files with this song's notes. null = list closed ──────
  const [otherVersions, setOtherVersions] = useState<OtherVersion[] | 'checking' | null>(null)
  const [copyNote, setCopyNote] = useState<string | null>(null)

  const [currentPath, setCurrentPath] = useState(filePath)
  const [currentName, setCurrentName] = useState(fileName)
  const [meta, setMeta] = useState<MidiFileMetadata | null>(null)
  const [hasLyrics, setHasLyrics] = useState<boolean | null>(null)  // null: not a MIDI file
  // an Orfeo version (_ORFEO_vN): rebuilt easier / with the tune, or your own; and its original
  const [version, setVersion] = useState<{ kind: 'easier' | 'tune' | 'yours'; from: string; original: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const thisSong = async () => {
    const own = await window.electronAPI.loadMidiFromPath(currentPath)
    return own ? readSong(base64ToBytes(own.base64), currentName) : null
  }

  const compare = (me: ReturnType<typeof parseMidiBuffer>, bytes: Uint8Array, name: string): OtherVersion | null => {
    try {
      const other = readSong(bytes, name)
      const share = matchSongs(other, me)?.share ?? 0
      return share >= SAME_SONG ? { name, bytes, share, bars: describeBars(other) } : null
    } catch { return null }  // not a MIDI file Orfeo can read
  }

  const findVersions = async () => {
    setCopyNote(null)
    setOtherVersions('checking')
    const found: OtherVersion[] = []
    try {
      const me = await thisSong()
      const named = (useStore.getState() as any).libraryFiles as { path: string; name: string }[]
      for (const f of named.filter(x => x.path !== currentPath && likelySameSong(currentName, x.name)).slice(0, 24)) {
        const file = me && await window.electronAPI.loadMidiFromPath(f.path)
        const v = me && file ? compare(me, base64ToBytes(file.base64), f.name) : null
        if (v) found.push(v)
      }
    } catch (e) { console.error('[Orfeo] comparing versions failed:', e) }
    setOtherVersions(found.sort((a, b) => b.share - a.share))
  }

  const chooseVersion = async () => {
    const picked = await window.electronAPI.openMidiFile()
    if (!picked) return
    const me = await thisSong()
    const v = me ? compare(me, base64ToBytes(picked.base64), picked.fileName) : null
    if (v) onCopyBars(currentPath, { bytes: v.bytes, name: v.name })
    else setCopyNote(t`That file doesn't have the same notes as this song, so its bars wouldn't fit.`)
  }

  const [artistDraft, setArtistDraft] = useState('')
  const [songDraft, setSongDraft] = useState('')
  // ── Double-click-to-edit — same pattern as track renaming in the Playback
  // Editor: a plain label until double-clicked, then an inline input; blur
  // or Enter commits into the draft, Escape discards the in-progress edit.
  const [editingArtist, setEditingArtist] = useState(false)
  const [artistEditValue, setArtistEditValue] = useState('')
  const [editingSong, setEditingSong] = useState(false)
  const [songEditValue, setSongEditValue] = useState('')
  const artistInputRef = useRef<HTMLInputElement>(null)
  const songInputRef = useRef<HTMLInputElement>(null)
  const [log, setLog] = useState<FileLogEvent[] | null>(null)
  const [versions, setVersions] = useState<FileVersion[] | null>(null)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const versionsRef = useRef<HTMLDivElement>(null)

  // ── Draggable — starts centered (backdrop flex-centers it); once dragged,
  // switches to an explicit fixed position that escapes that centering. ────
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const dragState = useRef<{ startX: number; startY: number; startPosX: number; startPosY: number } | null>(null)
  // ── Only rendered while a file-info target is set (see SettingsPanel) —
  // always active while this component exists. ─────────────────────────────
  useFocusTrap(panelRef, true)

  const startDrag = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-no-drag]')) return
    e.preventDefault()
    const rect = panelRef.current?.getBoundingClientRect()
    const startPos = pos ?? { x: rect?.left ?? 0, y: rect?.top ?? 0 }
    if (!pos) setPos(startPos)
    dragState.current = { startX: e.clientX, startY: e.clientY, startPosX: startPos.x, startPosY: startPos.y }
  }

  const onDragMove = useCallback((e: MouseEvent) => {
    const ds = dragState.current
    if (!ds) return
    // y floor of 44, not 0 — keeps the top edge clear of the 40px
    // titleBarOverlay (electron/main.ts) where Windows draws its own window
    // controls on top of everything in the DOM.
    setPos({ x: ds.startPosX + (e.clientX - ds.startX), y: Math.max(44, ds.startPosY + (e.clientY - ds.startY)) })
  }, [])
  const onDragEnd = useCallback(() => { dragState.current = null }, [])

  useEffect(() => {
    window.addEventListener('mousemove', onDragMove)
    window.addEventListener('mouseup', onDragEnd)
    return () => {
      window.removeEventListener('mousemove', onDragMove)
      window.removeEventListener('mouseup', onDragEnd)
    }
  }, [onDragMove, onDragEnd])

  // ── Track the props — the modal is reused (no remount) when the target file
  // changes, e.g. a rename in this same popup, or reopening File info on a
  // different row while one is already open. Without this, currentPath stays
  // frozen at the first-mounted value and the metadata/history below describe
  // the wrong file. ─────────────────────────────────────────────────────────
  useEffect(() => { setCurrentPath(filePath); setCurrentName(fileName) }, [filePath, fileName])

  useEffect(() => {
    setLog(null); setVersions(null)
    window.electronAPI.getFileLog(currentPath).then(setLog).catch(() => setLog([]))
    window.electronAPI.listFileVersions(currentPath).then(setVersions).catch(() => setVersions([]))
  }, [currentPath])

  useEffect(() => {
    let cancelled = false
    setMeta(null); setError(null); setVersion(null)
    ;(async () => {
      try {
        const result = await window.electronAPI.loadMidiFromPath(currentPath)
        if (!result) throw new Error(t`Could not read file`)
        const buffer = base64ToBuffer(result.base64)
        const parsed = parseMidiMetadata(buffer, currentName)
        if (!cancelled) {
          setMeta(parsed)
          // read from the file itself, whatever Settings › Show files with lyrics says
          setHasLyrics(/\.(mid|midi|kar)$/i.test(currentPath) ? fileHasLyrics(buffer) : null)
          if (isOrfeoVersionBase(currentName.replace(/\.midi?$/i, ''))) void (async () => {
            let mark: ReturnType<typeof arrangedIn> = null
            try { mark = arrangedIn((new Midi(new Uint8Array(buffer)).header as any).meta) } catch {}
            const original = await window.electronAPI.originalOf(currentPath).catch(() => null)
            const from = (original ?? mark?.original ?? '').split(/[\\/]/).pop() ?? ''
            if (!cancelled) setVersion({ kind: mark?.mode ?? 'yours', from, original })
          })()
          setArtistDraft(parsed.artist ?? '')
          setSongDraft(parsed.song ?? '')
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? t`Could not read file`)
      }
    })()
    return () => { cancelled = true }
  }, [currentPath, currentName])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  useEffect(() => {
    if (!versionsOpen) return
    const handler = (e: MouseEvent) => {
      if (versionsRef.current && !versionsRef.current.contains(e.target as Node)) setVersionsOpen(false)
    }
    window.addEventListener('mousedown', handler)
    return () => window.removeEventListener('mousedown', handler)
  }, [versionsOpen])

  const dirty = !!meta && (artistDraft !== (meta.artist ?? '') || songDraft !== (meta.song ?? ''))
  const swapDrafts = () => { setArtistDraft(songDraft); setSongDraft(artistDraft) }

  const startEditArtist = () => { setArtistEditValue(artistDraft); setEditingArtist(true) }
  const commitArtist = () => { setArtistDraft(artistEditValue.trim()); setEditingArtist(false) }
  const cancelArtist = () => setEditingArtist(false)
  const startEditSong = () => { setSongEditValue(songDraft); setEditingSong(true) }
  const commitSong = () => { setSongDraft(songEditValue.trim()); setEditingSong(false) }
  const cancelSong = () => setEditingSong(false)

  useEffect(() => { if (editingArtist) artistInputRef.current?.select() }, [editingArtist])
  useEffect(() => { if (editingSong) songInputRef.current?.select() }, [editingSong])

  // ── Save — the only point that actually touches disk. Artist/Song are
  // staged in local state (and the swap icon just swaps those two staged
  // values) so a run of edits produces one real rename, not one per
  // keystroke or swap click. ─────────────────────────────────────────────
  const handleSaveRename = async () => {
    if (!dirty || saving) return
    const newName = buildRenamedFileName(currentName, artistDraft, songDraft)
    if (!newName) { setError(t`Song is required`); return }
    if (newName === currentName) return
    setSaving(true)
    try {
      const result = await window.electronAPI.renameLibraryFile(currentPath, newName)
      if (result.ok && result.newPath) {
        onRenamed(currentPath, result.newPath, newName)
        setCurrentPath(result.newPath)
        setCurrentName(newName)
      } else {
        setError(result.reason === 'exists' ? t`A file with that name already exists` : t`Rename failed`)
      }
    } finally {
      setSaving(false)
    }
  }

  // ── Switch the popup to view a different version — navigation only, never
  // loads the file into the app. Read-only per design: no delete here. ──────
  const openVersion = (v: FileVersion) => {
    setVersionsOpen(false)
    if (v.path === currentPath) return
    setCurrentPath(v.path)
    setCurrentName(v.name)
  }
  const currentVersion = versions?.find(v => v.path === currentPath)
  const currentVersionLabel = currentVersion ? (currentVersion.version === 0 ? t`Original` : `v${currentVersion.version}`) : null

  // This song's tags, kept by Orfeo (right-click › Tag in the Library)
  const songTags = useStore(s => s.songTags[currentPath])
  // two to a line (wider than tall, like the other windows); `wide` has a line of its own
  const rows: { label: string; value: string; node?: ReactNode; wide?: boolean }[] = meta ? [
    { label: t`Key`, value: formatKeyOrDash(meta.key, noteNaming, accidentals) },
    { label: t`BPM`, value: String(meta.bpm) },
    { label: t`Time`, value: meta.timeSignature },
    { label: t`Tracks`, value: String(meta.trackCount) },
    { label: t`Lyrics`, value: hasLyrics === null ? '—' : hasLyrics ? t`Yes` : t`No` },
    { label: t`Tags`, value: songTags?.length ? songTags.join(', ') : '—',
      node: songTags?.length ? <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{songTags.map(tag => <TagPill key={tag} label={tag} />)}</span> : undefined },
    ...(version ? [{
      label: t`Version`, wide: true,
      value: version.kind === 'easier' ? t`Easier to play` : version.kind === 'tune' ? t`With the tune on top` : t`Your version`,
      node: (
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={version.original ?? undefined}>
            {version.kind === 'easier' ? t`Easier to play` : version.kind === 'tune' ? t`With the tune on top` : t`Your version`}
            {version.from ? (version.kind === 'yours' ? t`, of ${version.from}` : t`, rebuilt from ${version.from}`) : ''}
            {!version.original ? t` (the original isn't where it was)` : ''}
          </span>
          {version.original && (
            <button onClick={() => { const o = version.original!; onClose(); void openSongByPath(o) }}
              style={{ flexShrink: 0, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 10, fontFamily: 'var(--font-ui)', color: 'var(--text-amber)' }}>
              {t`Open the original`}
            </button>
          )}
        </span>
      ),
    }] : []),
    { label: t`Copyright`, value: meta.copyright ?? '—', wide: true },
  ] : []

  return createPortal(
    <div
      className="app-no-drag"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 99999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t`File info`}
        className="orfeo-modal-glow app-no-drag"
        style={{
          background: 'var(--bg-modal)', border: '1px solid var(--border2)',
          borderRadius: 'var(--radius-lg)', padding: '16px 18px', width: 'min(640px, calc(100vw - 32px))', boxSizing: 'border-box',
          '--_modal-shadow': 'var(--elevation-modal)',
          ...(pos ? { position: 'fixed', left: pos.x, top: pos.y } : {}),
        } as CSSProperties}
        onMouseDown={e => e.stopPropagation()}
      >
        <div onMouseDown={startDrag} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, cursor: 'grab' }}>
          <DragGrip />
          <OrfeoMark height={22} />
          <span style={{
            flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)', fontSize: 14,
            color: 'var(--text-amber)', letterSpacing: '0.08em', textTransform: 'uppercase',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {t`File info`}
          </span>
          <button
            data-no-drag onClick={onClose}
            style={modalCloseButtonStyle}
            onMouseEnter={e => e.currentTarget.style.color = modalCloseButtonHoverColor}
            onMouseLeave={e => e.currentTarget.style.color = modalCloseButtonIdleColor}
          >
            <X size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <MarqueeText name={currentName} spanStyle={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }} />
          {versions && versions.length > 1 && (
            <div ref={versionsRef} style={{ position: 'relative', flexShrink: 0 }}>
              <button
                onClick={() => setVersionsOpen(o => !o)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 3, padding: '3px 6px', borderRadius: 4,
                  border: `1px solid ${versionsOpen ? 'var(--accent-amber-strong)' : 'var(--border2)'}`,
                  background: versionsOpen ? 'var(--accent-amber-subtle)' : 'transparent',
                  color: 'var(--text-amber)', fontSize: 10, fontFamily: 'var(--font-mono)', cursor: 'pointer',
                }}
              >
                {currentVersionLabel ?? '—'} <ChevronDown size={10} style={{ transform: versionsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </button>
              {versionsOpen && (
                <div style={{
                  position: 'absolute', top: '100%', right: 0, marginTop: 4, zIndex: 1,
                  background: 'var(--bg-modal-header)', border: '1px solid var(--border2)', borderRadius: 4,
                  boxShadow: '0 4px 16px rgba(0,0,0,0.5)', minWidth: 90, overflow: 'hidden',
                }}>
                  {versions.map(v => (
                    <button
                      key={v.path}
                      onClick={() => openVersion(v)}
                      style={{
                        display: 'block', width: '100%', textAlign: 'left', padding: '5px 10px',
                        background: v.path === currentPath ? 'var(--accent-amber-subtle)' : 'transparent',
                        border: 'none', color: v.path === currentPath ? 'var(--text-amber)' : 'var(--text-default)',
                        fontSize: 10, fontFamily: 'var(--font-mono)', cursor: 'pointer',
                      }}
                      onMouseEnter={e => { if (v.path !== currentPath) e.currentTarget.style.background = 'var(--bg-tile)' }}
                      onMouseLeave={e => { if (v.path !== currentPath) e.currentTarget.style.background = 'transparent' }}
                    >
                      {v.version === 0 ? t`Original` : `v${v.version}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div style={{ fontSize: 11, color: 'var(--status-error-banner-text)', marginBottom: 10 }}>{error}</div>
        )}

        {!meta && !error && (
          <div style={{ fontSize: 11, color: 'var(--text-inactive)', padding: '8px 0' }}>{t`Reading file…`}</div>
        )}

        {meta && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {/* ── Artist/Song — double-click to edit, same interaction as track
                renaming in the Playback Editor. Staged in local state; a real
                file rename only happens on Save below, never per keystroke. ── */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', minHeight: 24, boxSizing: 'border-box' }}>
              <span style={{ width: 70, flexShrink: 0, fontSize: 10, lineHeight: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent-amber-icon-dim)' }}>
                {t`Artist`}
              </span>
              {editingArtist ? (
                <input
                  ref={artistInputRef}
                  value={artistEditValue}
                  onChange={e => setArtistEditValue(e.target.value)}
                  onBlur={commitArtist}
                  onKeyDown={e => { if (e.key === 'Enter') commitArtist(); if (e.key === 'Escape') cancelArtist() }}
                  style={{
                    flex: 1, minWidth: 0, fontSize: 'var(--text-sm)', fontWeight: 500, fontFamily: 'var(--font-ui)',
                    color: 'var(--text-active)', background: 'var(--bg-row)',
                    border: '1px solid var(--accent-amber-strong)', borderRadius: 3,
                    padding: '1px 5px', outline: 'none',
                  }}
                />
              ) : (
                <span
                  onDoubleClick={startEditArtist}
                  onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-default)' }}
                  style={{
                    flex: 1, minWidth: 0, fontSize: 10, lineHeight: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-default)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    cursor: PENCIL_CURSOR, transition: 'color 0.12s',
                  }}
                >
                  {artistDraft || '—'}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', minHeight: 24, boxSizing: 'border-box', borderTop: '1px solid var(--border-row)' }}>
              <span style={{ width: 70, flexShrink: 0, fontSize: 10, lineHeight: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent-amber-icon-dim)' }}>
                {t`Song`}
              </span>
              {editingSong ? (
                <input
                  ref={songInputRef}
                  value={songEditValue}
                  onChange={e => setSongEditValue(e.target.value)}
                  onBlur={commitSong}
                  onKeyDown={e => { if (e.key === 'Enter') commitSong(); if (e.key === 'Escape') cancelSong() }}
                  style={{
                    flex: 1, minWidth: 0, fontSize: 'var(--text-sm)', fontWeight: 500, fontFamily: 'var(--font-ui)',
                    color: 'var(--text-active)', background: 'var(--bg-row)',
                    border: '1px solid var(--accent-amber-strong)', borderRadius: 3,
                    padding: '1px 5px', outline: 'none',
                  }}
                />
              ) : (
                <span
                  onDoubleClick={startEditSong}
                  onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-default)' }}
                  style={{
                    flex: 1, minWidth: 0, fontSize: 10, lineHeight: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-default)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    cursor: PENCIL_CURSOR, transition: 'color 0.12s',
                  }}
                >
                  {songDraft || '—'}
                </span>
              )}
              <button
                onClick={swapDrafts}
                style={{
                  flexShrink: 0, background: 'none', border: '1px solid var(--border2)', borderRadius: 4,
                  padding: '3px 5px', display: 'flex', alignItems: 'center',
                  color: 'var(--text-dim-control)', cursor: 'pointer', transition: 'all 0.12s',
                }}
                onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-dim-control)'; e.currentTarget.style.borderColor = 'var(--border2)' }}
              >
                <ArrowLeftRight size={11} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 24 }}>
            {rows.map(row => (
              <div key={row.label} style={{
                gridColumn: row.wide ? '1 / -1' : undefined,
                display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', minHeight: 24, boxSizing: 'border-box',
                borderTop: '1px solid var(--border-row)',
              }}>
                <span style={{ width: 70, flexShrink: 0, fontSize: 10, lineHeight: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent-amber-icon-dim)' }}>
                  {row.label}
                </span>
                <span style={{
                  flex: 1, minWidth: 0, fontSize: 10, lineHeight: '11px', fontFamily: 'var(--font-mono)',
                  color: row.value === '—' ? 'var(--text-inactive)' : 'var(--text-default)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {row.node ?? row.value}
                </span>
              </div>
            ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 10 }}>
              <button
                onClick={handleSaveRename}
                disabled={!dirty || saving}
                style={{
                  flex: 1, padding: '6px 0', borderRadius: 'var(--radius-md)',
                  background: dirty ? 'var(--text-amber)' : 'var(--bg-tile)',
                  border: 'none', color: dirty ? 'var(--text-near-black)' : 'var(--text-inactive)',
                  fontSize: 'var(--text-sm)', fontWeight: 600, cursor: dirty && !saving ? 'pointer' : 'default',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
              >
                <Save size={13} /> {saving ? t`Saving…` : t`Save changes`}
              </button>
              <button
                onClick={() => window.electronAPI.showItemInFolder(currentPath)}
                style={{
                  flex: 1, padding: '6px 0', borderRadius: 'var(--radius-md)',
                  background: 'transparent', border: '1px solid var(--border2)', color: 'var(--text-muted)',
                  fontSize: 'var(--text-sm)', fontWeight: 600, cursor: 'pointer', transition: 'all 0.12s',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
                onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border2)' }}
              >
                <FolderOpen size={13} /> {t`Show in folder`}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 8 }}>
            <Tooltip
              title={t`Rebuild tempo`}
              description={noteEditorActive
                ? t`Close the Note Editor first.`
                : t`For songs with the wrong tempo or bar lines.\nPlays from the start so you can tap the beat.\nNothing changes until you press Keep.`}
              placement="top"
              wrapperStyle={{ display: 'block', flex: 1 }}
            >
              <button
                onClick={() => onRebuildTempo(currentPath)}
                disabled={noteEditorActive}
                style={{
                  width: '100%', padding: '6px 0', borderRadius: 'var(--radius-md)',
                  background: 'transparent', border: '1px solid var(--border2)', color: 'var(--text-muted)',
                  fontSize: 'var(--text-sm)', fontWeight: 600, cursor: noteEditorActive ? 'default' : 'pointer', transition: 'all 0.12s',
                  opacity: noteEditorActive ? 0.4 : 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
                onMouseEnter={e => { if (noteEditorActive) return; e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border2)' }}
              >
                <Timer size={13} /> {t`Rebuild tempo`}
              </button>
            </Tooltip>
            <Tooltip
              title={t`Copy bars`}
              description={noteEditorActive
                ? t`Close the Note Editor first.`
                : t`For a song with a better copy in your Library.\nUses that file's bars and tempo for this one.\nNothing changes until you press Keep.`}
              placement="top"
              wrapperStyle={{ display: 'block', flex: 1 }}
            >
              <button
                onClick={() => { if (otherVersions === null) findVersions(); else setOtherVersions(null) }}
                disabled={noteEditorActive}
                style={{
                  width: '100%', padding: '6px 0', borderRadius: 'var(--radius-md)',
                  background: 'transparent', border: '1px solid var(--border2)', color: 'var(--text-muted)',
                  fontSize: 'var(--text-sm)', fontWeight: 600, cursor: noteEditorActive ? 'default' : 'pointer', transition: 'all 0.12s',
                  opacity: noteEditorActive ? 0.4 : 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
                onMouseEnter={e => { if (noteEditorActive) return; e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border2)' }}
              >
                <Copy size={13} /> {t`Copy bars`}
              </button>
            </Tooltip>
            </div>
            {PRACTICE_VISIBLE && practiceOn && (
              <Tooltip
                title={t`Try it in practice mode`}
                description={keyboardConnected() ? t`Opens the song in practice mode: a lesson as usual, any other song as it is, with Orfeo's guess at the hands.` : t`Connect a keyboard to practise.`}
                placement="top"
                wrapperStyle={{ display: 'block', marginTop: 8 }}
              >
                <button
                  disabled={!keyboardConnected()}
                  onClick={() => { onClose(); void trySongInPractice(currentPath) }}
                  style={{
                    width: '100%', padding: '6px 0', borderRadius: 'var(--radius-md)',
                    background: 'var(--accent-amber-subtle)', border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)',
                    fontSize: 'var(--text-sm)', fontWeight: 600, cursor: keyboardConnected() ? 'pointer' : 'default', opacity: keyboardConnected() ? 1 : 0.4,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  }}
                >
                  <Piano size={13} /> {t`Try it in practice mode`}
                </button>
              </Tooltip>
            )}

            {otherVersions !== null && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {otherVersions === 'checking' ? (
                  <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)' }}>{t`Comparing notes…`}</span>
                ) : otherVersions.length === 0 ? (
                  <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)' }}>{t`No other version of this song found in your Library.`}</span>
                ) : (
                  <div style={{ maxHeight: 96, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {otherVersions.map(v => (
                      <button
                        key={v.name}
                        onClick={() => onCopyBars(currentPath, { bytes: v.bytes, name: v.name })}
                        style={{
                          display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 8px', textAlign: 'left', flexShrink: 0,
                          background: 'var(--bg-tile)', border: '1px solid transparent', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = 'transparent' }}
                      >
                        <span style={{ fontSize: 10, color: 'var(--text-default)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>{v.name}</span>
                        <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{v.bars} · {t`${Math.round(v.share * 100)}% same notes`}</span>
                      </button>
                    ))}
                  </div>
                )}
                {copyNote && <span style={{ fontSize: 10, color: 'var(--text-amber)' }}>{copyNote}</span>}
                {otherVersions !== 'checking' && (
                  <button
                    onClick={chooseVersion}
                    style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 10, color: 'var(--text-amber)' }}
                  >
                    {t`Choose another file…`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Practice mode (2.0, dev mode until then): how the song has come along ── */}
        {meta && PRACTICE_VISIBLE && <PracticeProgressSummary path={currentPath} />}
        {/* ── Orfeo History — real edits (Playback Editor, Note Editor, tempo/
            key, mixer saves) are embedded directly in the .mid file as
            ORFEO_HISTORY text meta-events, so they travel with the file
            across installs/copies. Renames/moves stay in a local sidecar
            JSON (electron/main.ts) since they don't rewrite the file's
            bytes; fileinfo:getLog merges both. Fixed height (~2 entries) so
            the popup's own height never grows with a longer history — extra
            entries scroll inside it instead. ── */}
        {meta && (
          <div style={{ marginTop: 12, borderTop: '1px solid var(--border-row)', paddingTop: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-amber-icon-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
              {t`Orfeo History`}
            </div>
            <div style={{ height: 52, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {log === null ? (
                <div style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)' }}>{t`Loading…`}</div>
              ) : log.length === 0 ? (
                <div style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)' }}>{t`No recorded changes yet.`}</div>
              ) : (
                [...log].reverse().map((ev, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, fontSize: 10, fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                    <span style={{ flexShrink: 0, color: 'var(--text-inactive)', whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', lineHeight: 1.3 }}>
                      <span>{formatLogDate(ev.timestamp)}</span>
                      <span>{formatLogTime(ev.timestamp)}</span>
                    </span>
                    <span style={{ color: 'var(--text-default)' }}>{ev.summary}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
