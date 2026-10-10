// Preload script - runs in the renderer process before web content loads
// This is intentionally minimal for security (contextIsolation: true, sandbox: true)
const { contextBridge } = require('electron');

// Expose a minimal, safe API to the renderer if needed
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
});