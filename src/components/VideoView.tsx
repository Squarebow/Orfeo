import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChevronLeft, Folder, FileVideo, Maximize, Minimize, Play, Pause, Square, RefreshCw, Trash2, Pencil, FolderOpen } from 'lucide-react'
import { t } from '../utils/i18n'

// ── Video viewer — a file handler on the left (defaults to the Desktop
// training videos) and a player on the right. Playback is VLC's engine drawn
// straight into a window inside the app (electron/main.ts, --drawable-xid), so
// every format VLC supports plays here with no conversion. ──────────────────

const VIDEO_EXT = new Set(['mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'mpg', 'mpeg', 'wmv', 'flv', 'ogv', 'ogm', '3gp', '3g2', 'ts', 'm2ts', 'mts', 'vob', 'divx', 'asf', 'f4v'])
const isVideo = (n: string) => VIDEO_EXT.has((n.split('.').pop() ?? '').toLowerCase())
const fmt = (s: number) => { const m = Math.floor((s || 0) / 60); const sec = Math.floor((s || 0) % 60); return `${m}:${String(sec).padStart(2, '0')}` }

interface Entry { name: string; path: string; isDir: boolean }

export default function VideoView({ active = true, compact = false, onVideoOpened }: {
  active?: boolean
  compact?: boolean
  onVideoOpened?: () => void
} = {}) {
  const [root, setRoot] = useState('')
  const [dir, setDir] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [playError, setPlayError] = useState('')
  const [playing, setPlaying] = useState<string | null>(null)
  const [lastVideo, setLastVideo] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [full, setFull] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; entry: Entry } | null>(null)
  const [rename, setRename] = useState<{ entry: Entry; value: string } | null>(null)
  const [st, setSt] = useState<{ state: string; time: number; length: number; rate: number }>({ state: '', time: 0, length: 0, rate: 1 })
  // While the user drags the seek bar, don't let the poll overwrite the value
  const dragRef = useRef(false)
  const seekRequest = useRef(0)
  const seekPending = useRef(false)
  const playRequest = useRef(0)
  const [dragTime, setDragTime] = useState<number | null>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => { void window.electronAPI.videoRoot().then((r) => { setRoot(r); setDir(r) }) }, [])

  const refresh = useCallback(async (d: string) => {
    const res = await window.electronAPI.listDir(d)
    setEntries(res?.ok ? res.entries : [])
  }, [])
  useEffect(() => { if (dir) void refresh(dir) }, [dir, refresh])

  const folders = useMemo(() => entries.filter((e) => e.isDir), [entries])
  const videos = useMemo(() => entries.filter((e) => !e.isDir && isVideo(e.name)), [entries])
  const parent = dir.replace(/\/[^/]+\/?$/, '') || '/'

  const areaBounds = useCallback(() => {
    const r = areaRef.current?.getBoundingClientRect()
    return r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
  }, [])

  // Stop native playback when the view unmounts
  useEffect(() => () => { void window.electronAPI.videoEmbedStop() }, [])

  // Poll VLC for position/state (drives the seek bar, clock and play/pause icon)
  const missRef = useRef(0)
  useEffect(() => {
    if (!playing) { setSt({ state: '', time: 0, length: 0, rate: 1 }); return }
    let alive = true
    let polling = false
    missRef.current = 0
    const tick = async () => {
      if (polling) return
      polling = true
      const seek = seekRequest.current
      const d = await window.electronAPI.videoVlc('status')
      polling = false
      if (!alive) return
      if (d) {
        missRef.current = 0
        if (Number(d.length) > 0) { setLastVideo(playing); onVideoOpened?.() }
        setSt((prev) => ({
          state: String(d.state ?? ''),
          time: dragRef.current || seekPending.current || seek !== seekRequest.current ? prev.time : (Number(d.time) || 0),
          length: Number(d.length) || prev.length,
          rate: Math.round((Number(d.rate) || 1) * 100) / 100,
        }))
      } else if (++missRef.current >= 6) {
        // VLC has gone (finished / closed) — clear playback
        setPlaying(null)
        if (document.fullscreenElement === panelRef.current) void document.exitFullscreen()
      }
    }
    const id = window.setInterval(tick, 500)
    void tick()
    return () => { alive = false; window.clearInterval(id) }
  }, [playing, onVideoOpened])

  useEffect(() => {
    const el = areaRef.current
    if (!el || !active) return
    const sync = () => {
      const bounds = areaBounds()
      if (bounds && bounds.width > 0 && bounds.height > 0) void window.electronAPI.videoEmbedLayout(bounds)
    }
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    sync()
    window.addEventListener('resize', sync)
    return () => { observer.disconnect(); window.removeEventListener('resize', sync) }
  }, [active, compact, areaBounds])

  useEffect(() => { void window.electronAPI.videoEmbedVisible(active) }, [active])

  useEffect(() => {
    const onFullscreen = () => setFull(document.fullscreenElement === panelRef.current)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])

  const play = useCallback(async (path: string) => {
    const bounds = areaBounds()
    if (!bounds) return
    const request = ++playRequest.current
    ++seekRequest.current
    seekPending.current = false
    dragRef.current = false
    setDragTime(null)
    setSt({ state: '', time: 0, length: 0, rate: 1 })
    setPlayError('')
    setPlaying(path)
    const result = await window.electronAPI.videoEmbedPlay({ filePath: path, bounds })
    if (request === playRequest.current && !result.ok) {
      setPlaying(null)
      setPlayError(result.error === 'no-vlc' ? t`Install VLC to play videos in Orfeo.`
        : result.error === 'requires-x11' ? t`Embedded video playback requires Linux with X11 or XWayland.`
        : t`Could not start video playback.`)
    }
  }, [areaBounds])

  const stop = useCallback(() => {
    ++playRequest.current
    ++seekRequest.current
    seekPending.current = false
    dragRef.current = false
    setDragTime(null)
    setPlaying(null)
    if (document.fullscreenElement === panelRef.current) void document.exitFullscreen()
    void window.electronAPI.videoEmbedStop()
  }, [])

  const seekTo = async (time: number) => {
    if (!st.length) return
    const request = ++seekRequest.current
    seekPending.current = true
    setDragTime(time)
    const result = await window.electronAPI.videoVlc('seek', Math.round(time))
    if (request !== seekRequest.current) return
    if (result) setSt((current) => ({ ...current, time }))
    seekPending.current = false
    setDragTime(null)
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement === panelRef.current) void document.exitFullscreen()
    else void panelRef.current?.requestFullscreen()
  }

  // Context menu dismiss
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const id = window.setTimeout(() => { window.addEventListener('mousedown', close); window.addEventListener('keydown', close) }, 0)
    return () => { window.clearTimeout(id); window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close) }
  }, [menu])

  const doReveal = (e: Entry) => { setMenu(null); void window.electronAPI.showItemInFolder(e.path) }
  const doRename = (e: Entry) => { setMenu(null); setRename({ entry: e, value: e.name }) }
  const doDelete = async (e: Entry) => {
    setMenu(null)
    const r: any = await window.electronAPI.showMessageBox({
      type: 'question', buttons: [t`Move to Trash`, t`Cancel`], defaultId: 1, cancelId: 1,
      message: t`Move "${e.name}" to Trash?`, detail: e.path,
    })
    if (!(r === 0 || r?.response === 0)) return
    const res = await window.electronAPI.deletePath(e.path)
    if (res?.ok) { if (playing === e.path) stop(); void refresh(dir) }
  }
  const submitRename = async () => {
    if (!rename) return
    const name = rename.value.trim()
    if (name && name !== rename.entry.name) {
      const res = await window.electronAPI.renamePath(rename.entry.path, name)
      if (res?.ok) {
        if (playing === rename.entry.path && res.path) void play(res.path)
        await refresh(dir)
      }
    }
    setRename(null)
  }

  const rowStyle = (active: boolean): CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', cursor: 'pointer', borderRadius: 6,
    fontFamily: 'var(--font-ui)', fontSize: 13,
    background: active ? 'var(--accent-amber-medium)' : 'transparent',
    color: active ? 'var(--text-amber)' : 'var(--text-muted)', userSelect: 'none',
  })
  const menuItem = (danger = false): CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', cursor: 'pointer', borderRadius: 5,
    fontSize: 13, fontFamily: 'var(--font-ui)', color: danger ? 'var(--status-error)' : 'var(--text-default)',
  })
  const barBtn: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 12, fontFamily: 'var(--font-ui)' }

  return (
    <div ref={panelRef} style={{ width: '100%', height: '100%', display: 'flex', background: 'var(--bg-modal)', overflow: 'hidden' }}>
      {/* ── Left: file handler ── */}
      <div style={{ width: collapsed ? 46 : 340, flexShrink: 0, display: full || compact ? 'none' : 'flex', flexDirection: 'column', background: 'var(--bg-modal)', borderRight: '1px solid var(--border)', transition: 'width 0.12s' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 8px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <button onClick={() => setCollapsed((c) => !c)} title={collapsed ? t`Show files` : t`Hide files`}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <ChevronLeft size={16} style={collapsed ? { transform: 'rotate(180deg)' } : undefined} />
          </button>
          {!collapsed && <span style={{ color: 'var(--text-amber)', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', fontFamily: 'var(--font-ui)' }}>{t`Videos`}</span>}
          {!collapsed && <button onClick={() => refresh(dir)} title={t`Refresh`} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: 6, border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}><RefreshCw size={13} /></button>}
        </div>

        {!collapsed && (<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
            <button onClick={() => setDir(parent)} disabled={dir === parent} title={t`Up`}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: 6, border: '1px solid var(--border2)', background: 'transparent', color: dir === parent ? 'var(--text-dimmest)' : 'var(--text-muted)', cursor: dir === parent ? 'default' : 'pointer' }}><ChevronLeft size={14} /></button>
            <span title={dir} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)' }}>
              {dir === root ? t`Training videos` : dir.split('/').slice(-2).join('/')}
            </span>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 6 }}>
            {folders.map((f) => (
              <div key={f.path} data-vfolder={f.path} style={rowStyle(false)} onClick={() => setDir(f.path)}
                onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, entry: f }) }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--state-hover-bg)' }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}>
                <Folder size={15} style={{ flexShrink: 0, color: 'var(--text-amber)' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
              </div>
            ))}
            {videos.map((v) => (
              <div key={v.path} data-vfile={v.path} style={rowStyle(playing === v.path)} onClick={() => play(v.path)}
                onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, entry: v }) }}
                onMouseEnter={(e) => { if (playing !== v.path) e.currentTarget.style.background = 'var(--state-hover-bg)' }} onMouseLeave={(e) => { if (playing !== v.path) e.currentTarget.style.background = 'transparent' }}>
                <FileVideo size={15} style={{ flexShrink: 0, color: playing === v.path ? 'var(--text-amber)' : 'var(--text-muted)' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</span>
              </div>
            ))}
            {folders.length === 0 && videos.length === 0 && (
              <div style={{ padding: 12, fontSize: 12, color: 'var(--text-dimmest)', fontFamily: 'var(--font-ui)' }}>{t`No videos in this folder.`}</div>
            )}
          </div>
        </>)}
      </div>

      {/* VLC draws directly into a native window aligned with the picture area. */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-modal)' }}>
        {compact && (
          <div title={lastVideo?.split('/').pop()} className="orfeo-mini-video-title">{lastVideo?.split('/').pop()}</div>
        )}
        <div ref={areaRef} data-video-area style={{ position: 'relative', background: '#000', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {!playing && (compact && lastVideo ? (
            <button type="button" className="orfeo-mini-control" onClick={() => void play(lastVideo)}>{t`Replay last video`}</button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
              <Play size={40} color="var(--text-dimmest)" />
              <div role="status" style={{ color: 'var(--text-inactive)', fontFamily: 'var(--font-ui)', fontSize: 14 }}>{playError || t`Pick a video on the left to play it.`}</div>
            </div>
          ))}
        </div>

        <div style={{ flexShrink: 0, background: 'var(--bg-modal)', borderTop: '1px solid var(--border)', padding: compact ? '0 6px 5px' : '2px 12px 6px' }}>
          {/* Seek bar */}
          <input type="range" min={0} max={st.length || 0} step={0.1}
            value={dragTime != null ? dragTime : Math.min(st.time, st.length || 0)}
            aria-label={t`Seek`}
            onPointerDown={() => { dragRef.current = true }}
            onChange={(e) => {
              const time = Number(e.currentTarget.value)
              if (dragRef.current) setDragTime(time)
              else void seekTo(time)
            }}
            onPointerUp={(e) => {
              dragRef.current = false
              void seekTo(Number(e.currentTarget.value))
            }}
            onPointerCancel={() => { dragRef.current = false; setDragTime(null) }}
            disabled={!playing || !st.length}
            style={{ width: '100%', accentColor: 'var(--text-amber)', cursor: playing ? 'pointer' : 'default', margin: 0 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 5 : 10 }}>
            <button onClick={() => void window.electronAPI.videoVlc('pl_pause')} disabled={!playing}
              aria-label={st.state === 'playing' ? t`Pause` : t`Play`}
              title={st.state === 'playing' ? t`Pause` : t`Play`}
              style={{ ...barBtn, padding: '4px 10px', color: playing ? 'var(--text-active)' : 'var(--text-muted)' }}>
              {st.state === 'playing' ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button onClick={stop} disabled={!playing} aria-label={t`Stop`} title={t`Stop`} style={{ ...barBtn, padding: '4px 8px' }}><Square size={14} /></button>
            <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)', whiteSpace: 'nowrap' }}>{playing ? `${fmt(st.time)} / ${fmt(st.length)}` : ''}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)', textAlign: 'right' }}>
              {!compact && playing ? playing.split('/').pop() : ''}
            </span>
            <select value={st.rate} disabled={!playing} aria-label={t`Speed`} title={t`Speed`}
              onChange={(e) => { const r = Number(e.target.value); setSt((s) => ({ ...s, rate: r })); void window.electronAPI.videoVlc('rate', r) }}
              style={{ ...barBtn, padding: '4px 4px' }}>
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <option key={r} value={r}>{r}x</option>)}
            </select>
            {!compact && <button onClick={toggleFullscreen} style={barBtn}
              onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--text-amber)' }} onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border2)' }}>
              {full ? <Minimize size={13} /> : <Maximize size={13} />} {full ? t`Exit` : t`Full screen`}
            </button>}
          </div>
        </div>
      </div>

      {/* Right-click menu */}
      {menu && (
        <div onMouseDown={(e) => e.stopPropagation()} style={{ position: 'fixed', left: menu.x, top: menu.y, zIndex: 400, minWidth: 190, background: 'var(--bg-modal)', border: '1px solid var(--border2)', borderRadius: 8, padding: 4, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
          <div style={{ ...menuItem(), borderBottom: '1px solid var(--border)', marginBottom: 4, paddingBottom: 8, color: 'var(--text-dimmest)', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{menu.entry.name}</div>
          {!menu.entry.isDir && (
            <div style={menuItem()} onClick={() => { setMenu(null); play(menu.entry.path) }} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--state-hover-bg)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}><Play size={13} /> {t`Play`}</div>
          )}
          <div style={menuItem()} onClick={() => doRename(menu.entry)} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--state-hover-bg)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}><Pencil size={13} /> {t`Rename…`}</div>
          <div style={menuItem()} onClick={() => doReveal(menu.entry)} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--state-hover-bg)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}><FolderOpen size={13} /> {t`Show in Files`}</div>
          <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
          <div style={menuItem(true)} onClick={() => void doDelete(menu.entry)} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--state-hover-bg)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}><Trash2 size={13} /> {t`Delete`}</div>
        </div>
      )}

      {/* Rename overlay */}
      {rename && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.5)' }} onMouseDown={() => setRename(null)}>
          <div onMouseDown={(e) => e.stopPropagation()} style={{ background: 'var(--bg-modal)', border: '1px solid var(--border2)', borderRadius: 10, padding: 16, minWidth: 420 }}>
            <div style={{ color: 'var(--text-amber)', fontFamily: 'var(--font-ui)', fontSize: 13, marginBottom: 8 }}>{t`Rename`}</div>
            <input autoFocus value={rename.value} onChange={(e) => setRename({ ...rename, value: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') void submitRename(); if (e.key === 'Escape') setRename(null) }}
              style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border2)', background: 'var(--bg-tile)', color: 'var(--text-active)', fontFamily: 'var(--font-mono)', fontSize: 13 }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button onClick={() => setRename(null)} style={{ padding: '6px 14px', borderRadius: 6, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 12 }}>{t`Cancel`}</button>
              <button onClick={() => void submitRename()} style={{ padding: '6px 14px', borderRadius: 6, border: 'none', background: 'var(--text-amber)', color: '#000', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>{t`Rename`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
