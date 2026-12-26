const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('iptv', {
  loadCreds: () => ipcRenderer.invoke('creds:load'),
  saveCreds: (c) => ipcRenderer.invoke('creds:save', c),
  clearCreds: () => ipcRenderer.invoke('creds:clear'),
  get: (url) => ipcRenderer.invoke('api:get', url),
  openVlc: (url) => ipcRenderer.invoke('vlc:open', url),
  transcodeUrl: (url, live, mode, ss) => ipcRenderer.invoke('transcode:url', url, live, mode, ss),
  detachScores: () => ipcRenderer.invoke('scores:detach'),
  dockScores: () => ipcRenderer.invoke('scores:dock'),
  getScoresOnTop: () => ipcRenderer.invoke('scores:ontop:get'),
  setScoresOnTop: (on) => ipcRenderer.invoke('scores:ontop:set', on),
  sportGuide: (req) => ipcRenderer.invoke('epg:sport', req),
  onGuideProgress: (cb) => ipcRenderer.on('epg:progress', (_e, p) => cb(p)),
  probe: (url) => ipcRenderer.invoke('media:probe', url),
  vodUrl: (url, o) => ipcRenderer.invoke('vod:url', url, o),
  vodPos: (id, t) => ipcRenderer.send('vod:pos', id, t),
  vodVtt: (id) => ipcRenderer.invoke('vod:vtt', id),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateDownload: () => ipcRenderer.invoke('update:download'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  updatePage: () => ipcRenderer.invoke('update:page'),
  onUpdateProgress: (cb) => ipcRenderer.on('update:progress', (_e, p) => cb(p)),
  scoresWatch: (m) => ipcRenderer.send('scores:watch', m),
  onScoresWatch: (cb) => ipcRenderer.on('scores:watch', (_e, m) => cb(m)),
  log: (line) => ipcRenderer.send('journal', String(line).slice(0, 500)),
  onScoresDocked: (cb) => ipcRenderer.on('scores:docked', () => cb())
});
