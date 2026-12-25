import { contextBridge, ipcRenderer, webUtils } from 'electron'

// ── zoom:changed needs more than one live listener at once — App.tsx (the
// hint toast) and SettingsPanel.tsx (the live Appearance readout) are both
// mounted simultaneously. removeAllListeners (the offX pattern every other
// push-event channel here uses) is only safe when a channel has at most one
// listener for the app's whole lifetime; with two, either side's cleanup
// effect re-running (e.g. on a hot-reload update to just one of them) wipes
// out the OTHER one's listener too. This map lets offZoomChanged remove
// only the one it was given. ────────────────────────────────────────────
const zoomListeners = new Map<(data: any) => void, (e: unknown, data: any) => void>()

// ── Native audio engine: main hands us one end of a MessageChannel; pass it
// to the page (a MessagePort can't cross contextBridge, window.postMessage can) ──
ipcRenderer.on('audio:port', (e) => { window.postMessage('orfeo-audio-port', '*', e.ports) })

contextBridge.exposeInMainWorld('electronAPI', {
  // Native audio engine (beta)
  connectNativeAudio:     () => ipcRenderer.invoke('audio:connect'),
  nativeSoundfontPaths:   (extraId: string | null) => ipcRenderer.invoke('audio:soundfontPaths', extraId),
  onNativeAudioHostExit:  (fn: (code: number) => void) => { ipcRenderer.removeAllListeners('audio:host-exit'); ipcRenderer.on('audio:host-exit', (_e, code) => fn(code)) },
  // Tablet or phone (remote/): the home-network link
  remoteStart:     () => ipcRenderer.invoke('remote:start'),
  remoteStop:      () => ipcRenderer.invoke('remote:stop'),
  remoteStatus:    () => ipcRenderer.invoke('remote:status'),
  remoteRestart:   () => ipcRenderer.invoke('remote:restart'),
  remoteForget:    () => ipcRenderer.invoke('remote:forget'),
  remoteTestWindow: (look: 'tablet' | 'phone') => ipcRenderer.invoke('remote:testWindow', look),
  remoteBroadcast: (json: string) => ipcRenderer.send('remote:broadcast', json),
  remoteSong:      (json: string) => ipcRenderer.send('remote:song', json),
  onRemoteAction:  (fn: (a: unknown) => void) => { ipcRenderer.removeAllListeners('remote:action'); ipcRenderer.on('remote:action', (_e, a) => fn(a)) },
  onRemoteDevices: (fn: (d: unknown[]) => void) => { ipcRenderer.removeAllListeners('remote:devices'); ipcRenderer.on('remote:devices', (_e, d) => fn(d)) },
  onRemoteJoin:    (fn: () => void) => { ipcRenderer.removeAllListeners('remote:join'); ipcRenderer.on('remote:join', () => fn()) },
  // Existing
  openMidiFile:       () => ipcRenderer.invoke('dialog:openMidi'),
  windowMinimize:     () => ipcRenderer.invoke('window:minimize'),
  windowMaximize:     () => ipcRenderer.invoke('window:maximize'),
  windowClose:        () => ipcRenderer.invoke('window:close'),
  // Prefs
  getPrefs:           () => ipcRenderer.invoke('prefs:get'),
  setPrefs:           (data: any) => ipcRenderer.invoke('prefs:set', data),
  setLanguage:        (code: string) => ipcRenderer.invoke('language:set', code),
  i18nBoot:           () => ipcRenderer.sendSync('i18n:boot'),
  i18nRefresh:        (force?: boolean) => ipcRenderer.invoke('i18n:refresh', force),
  i18nDownload:       (code: string) => ipcRenderer.invoke('i18n:download', code),
  i18nRememberReady:  (codes: string[]) => ipcRenderer.invoke('i18n:remember-ready', codes),
  i18nDev:            (overrides: unknown) => ipcRenderer.invoke('i18n:dev', overrides),
  // Library
  openFolder:         () => ipcRenderer.invoke('dialog:openFolder'),
  scanMidiFolder:     (path: string) => ipcRenderer.invoke('fs:scanMidiFolder', path),
  originalOf:         (path: string) => ipcRenderer.invoke('library:originalOf', path),
  findMovedSongs:     (wanted: string[], library: string[], dryRun?: boolean) => ipcRenderer.invoke('library:findMoved', wanted, library, dryRun),
  versionsOf:         (path: string) => ipcRenderer.invoke('library:versionsOf', path),
  removeVersion:      (path: string) => ipcRenderer.invoke('library:removeVersion', path),
  getDemoFolder:      () => ipcRenderer.invoke('app:getDemoFolder'),
  readLicenses:       () => ipcRenderer.invoke('app:readLicenses'),
  loadMidiFromPath:   (path: string) => ipcRenderer.invoke('fs:loadMidiFromPath', path),
  saveExport:         (songPath: string, libraryFolder: string | null, fileName: string, bytes: Uint8Array) => ipcRenderer.invoke('export:save', songPath, libraryFolder, fileName, bytes),
  statFiles:          (paths: string[]) => ipcRenderer.invoke('fs:statFiles', paths),
  checkLyrics:        (paths: string[]) => ipcRenderer.invoke('lyrics:check', paths),
  // MIDI Editor
  saveFileDialog:     (opts: any) => ipcRenderer.invoke('dialog:saveFile', opts),
  saveMidiEditor:     (payload: any) => ipcRenderer.invoke('editor:save', payload),
  saveMixerChannels:  (payload: any) => ipcRenderer.invoke('mixer:save', payload),
  openExternal:       (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  openFolderInExplorer: (folderPath: string) => ipcRenderer.invoke('shell:openFolder', folderPath),
  showItemInFolder:   (filePath: string) => ipcRenderer.invoke('shell:showItemInFolder', filePath),
  listLibraryFolders: (libraryFolder: string) => ipcRenderer.invoke('fs:listLibraryFolders', libraryFolder),
  createLibraryFolder: (libraryFolder: string, name: string) => ipcRenderer.invoke('fs:createLibraryFolder', libraryFolder, name),
  renameLibraryFolder: (libraryFolder: string, oldName: string, newName: string) => ipcRenderer.invoke('fs:renameLibraryFolder', libraryFolder, oldName, newName),
  deleteLibraryFolder: (libraryFolder: string, name: string) => ipcRenderer.invoke('fs:deleteLibraryFolder', libraryFolder, name),
  renameLibraryFile: (filePath: string, newName: string) => ipcRenderer.invoke('fs:renameLibraryFile', filePath, newName),
  getFileLog:  (filePath: string) => ipcRenderer.invoke('fileinfo:getLog', filePath),
  practiceLoad: (song: string) => ipcRenderer.invoke('practice:load', song),
  practiceSave: (song: string, data: unknown) => ipcRenderer.invoke('practice:save', song, data),
  practiceForget: (song: string) => ipcRenderer.invoke('practice:forget', song),
  practiceSaveCsv: (name: string, text: string) => ipcRenderer.invoke('practice:saveCsv', name, text),
  logFileEvent: (filePath: string, type: string, summary: string) => ipcRenderer.invoke('fileinfo:logEvent', filePath, type, summary),
  listFileVersions: (filePath: string) => ipcRenderer.invoke('fileinfo:listVersions', filePath),
  moveLibraryFiles: (filePaths: string[], libraryFolder: string, destFolderName: string | null) => ipcRenderer.invoke('fs:moveLibraryFiles', filePaths, libraryFolder, destFolderName),
  transcriptGenerate: (midiPath: string, noteNaming: string, accidentals: string) => ipcRenderer.invoke('transcript:generate', midiPath, noteNaming, accidentals),
  // Note Editor
  saveNoteEditor:      (payload: any) => ipcRenderer.invoke('noteEditor:save', payload),
  saveTempoKey:        (payload: any) => ipcRenderer.invoke('tempoKey:save', payload),
  showMessageBox:      (opts: any)    => ipcRenderer.invoke('dialog:messageBox', opts),
  confirmClose:        ()             => ipcRenderer.invoke('app:confirm-close'),
  setFullScreen:       (value: boolean) => ipcRenderer.invoke('window:setFullScreen', value),
  // answers main at once ("heard"), so a close is never mistaken for a stuck page
  // while an unsaved-changes question is open (electron/main.ts, CLOSE_ANSWER_MS)
  onSaveBeforeClose:   (fn: () => void) => ipcRenderer.on('app:save-before-close', () => { ipcRenderer.send('app:close-heard'); fn() }),
  offSaveBeforeClose:  ()             => ipcRenderer.removeAllListeners('app:save-before-close'),
  // Drag-and-drop file import
  getPathForFile:     (file: File) => webUtils.getPathForFile(file),
  // Open with Orfeo: a song double-clicked in the system
  takeOpenWithFile:   () => ipcRenderer.invoke('openWith:take'),
  onOpenWithFile:     (fn: (filePath: string) => void) => { ipcRenderer.removeAllListeners('app:open-file'); ipcRenderer.on('app:open-file', (_e, filePath) => fn(filePath)) },
  simulateOpenWith:   (filePath: string) => ipcRenderer.invoke('openWith:simulate', filePath),
  setHandModel:       (on: boolean) => ipcRenderer.invoke('hands:model', on),
  handReadsLoad:      () => ipcRenderer.invoke('handReads:load'),
  handReadsAdd:       (readings: [string, string][], done: string[]) => ipcRenderer.invoke('handReads:add', readings, done),
  handReadsForget:    () => ipcRenderer.invoke('handReads:forget'),
  resetSettings:      (opts: { keyboards: boolean }) => ipcRenderer.invoke('reset:settings', opts),
  resetLibrary:       (parts: string[]) => ipcRenderer.invoke('reset:library', parts),
  devFreshWindow:     () => ipcRenderer.invoke('dev:freshWindow'),
  devIsFreshWindow:   () => ipcRenderer.invoke('dev:isFreshWindow'),
  devFitInfo:         () => ipcRenderer.invoke('dev:fitInfo'),
  devUprightWindow:   (on: boolean) => ipcRenderer.invoke('dev:uprightWindow', on),
  devFitPretend:      (size: { w: number; h: number } | null) => ipcRenderer.invoke('dev:fitPretend', size),
  saveHandShare:      (name: string, bytes: Uint8Array) => ipcRenderer.invoke('hands:saveShare', name, bytes),
  copyMidiToLibrary:  (sourcePath: string, libraryFolder: string) => ipcRenderer.invoke('fs:copyMidiToLibrary', sourcePath, libraryFolder),
  // Foreign format import cache
  getCachedImport:    (sourcePath: string, cachePath: string) => ipcRenderer.invoke('fs:getCachedImport', sourcePath, cachePath),
  writeCachedImport:  (destPath: string, base64: string) => ipcRenderer.invoke('fs:writeCachedImport', destPath, base64),
  updateCachedImport: (destPath: string, base64: string) => ipcRenderer.invoke('fs:updateCachedImport', destPath, base64),
  // Downloadable extra soundfonts
  listSoundfonts:     () => ipcRenderer.invoke('soundfont:list'),
  downloadSoundfont:  (id: string) => ipcRenderer.invoke('soundfont:download', id),
  deleteSoundfont:    (id: string) => ipcRenderer.invoke('soundfont:delete', id),
  readSoundfont:      (id: string) => ipcRenderer.invoke('soundfont:read', id),
  importSoundfont:    () => ipcRenderer.invoke('soundfont:import'),
  onSoundfontProgress: (fn: (data: { id: string; progress: number }) => void) => ipcRenderer.on('soundfont:progress', (_e, data) => fn(data)),
  offSoundfontProgress: () => ipcRenderer.removeAllListeners('soundfont:progress'),
  // Auto-update (GitHub Releases)
  getUpdateInfo:      () => ipcRenderer.invoke('update:info'),
  checkForUpdates:    () => ipcRenderer.invoke('update:check'),
  getNewVersion:      () => ipcRenderer.invoke('update:new-version'),
  installUpdate:       () => ipcRenderer.invoke('update:install'),
  onUpdateStatus:      (fn: (data: any) => void) => ipcRenderer.on('update:status', (_e, data) => fn(data)),
  offUpdateStatus:     () => ipcRenderer.removeAllListeners('update:status'),
  // "Enjoying Orfeo?" note + Rate Orfeo (Store build)
  getSupportNoteInfo: () => ipcRenderer.invoke('note:info'),
  requestReview:      () => ipcRenderer.invoke('review:request'),
  neverShowSupportNote: () => ipcRenderer.invoke('note:never'),
  snoozeSupportNote:  () => ipcRenderer.invoke('note:snooze'),
  // App zoom (Ctrl +/−/0)
  getZoom:             () => ipcRenderer.invoke('zoom:get'),
  setZoom:             (percent: number) => ipcRenderer.invoke('zoom:set', percent),
  setFitToWindow:      (on: boolean) => ipcRenderer.invoke('zoom:fit', on),
  setTitleBarColours:  (c: { color: string; symbolColor: string }) => ipcRenderer.invoke('theme:titlebar', c),
  onZoomChanged:       (fn: (data: { percent: number; capped: boolean }) => void) => {
    const wrapped = (_e: unknown, data: any) => fn(data)
    zoomListeners.set(fn, wrapped)
    ipcRenderer.on('zoom:changed', wrapped)
  },
  offZoomChanged:      (fn: (data: { percent: number; capped: boolean }) => void) => {
    const wrapped = zoomListeners.get(fn)
    if (wrapped) { ipcRenderer.off('zoom:changed', wrapped); zoomListeners.delete(fn) }
  },
})
