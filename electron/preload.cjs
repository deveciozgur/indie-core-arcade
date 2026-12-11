/**
 * Güvenli köprü: oyun sayfası Node/Electron API'lerine erişemez; yalnızca PIN onaylı çıkış çağrısı açıktır.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kioskApp', {
  isDesktop: true,
  /** PIN ana süreçte tekrar doğrulanır; doğruysa uygulama kapanır */
  quit: (pin) => ipcRenderer.invoke('kiosk:quit', String(pin)),
  /** kurulu sürüm (app.getVersion) */
  version: () => ipcRenderer.invoke('get-app-version'),
  /** güncelleme: durum, manuel kontrol, indirilmiş sürümü kur */
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('install-update-now'),
  /** Windows açılışında otomatik başlat (yalnızca kurulu uygulamada etkili) */
  setAutoStart: (on) => ipcRenderer.invoke('set-auto-start', on === true),
  /** localStorage'ı hemen diske yaz (oyun kaydından sonra) */
  flush: () => ipcRenderer.invoke('kiosk:flush'),
  /** app.log'a kısa bir satır yaz */
  log: (msg) => ipcRenderer.invoke('kiosk:log', String(msg)),
  onUpdateStatus: (cb) => {
    const h = (_e, s) => cb(s);
    ipcRenderer.on('update-status', h);
    return () => ipcRenderer.removeListener('update-status', h);
  },
});
