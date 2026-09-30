const { app, BrowserWindow, Menu, shell } = require('electron')
const path = require('path')
const { spawn } = require('child_process')

const isDev = process.env.NODE_ENV !== 'production'
let mainWindow
let nextServer = null

function startNextServer() {
  const serverPath = path.join(__dirname, '..', '.next', 'standalone', 'server.js')
  nextServer = spawn('node', [serverPath], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: '3000', HOSTNAME: '127.0.0.1' },
    stdio: 'pipe',
  })
  nextServer.stdout.on('data', (data) => console.log(`[next] ${data.toString().trim()}`))
  nextServer.stderr.on('data', (data) => console.error(`[next] ${data.toString().trim()}`))
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Grox Supermarket — POS & ERP',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000')
    mainWindow.webContents.openDevTools()
  } else {
    setTimeout(() => {
      mainWindow.loadURL('http://127.0.0.1:3000')
    }, 3000)
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  Menu.setApplicationMenu(null)
  mainWindow.on('closed', () => { mainWindow = null })
}

app.whenReady().then(() => {
  if (!isDev) { startNextServer() }
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (nextServer) { nextServer.kill(); nextServer = null }
  if (process.platform !== 'darwin') app.quit()
})
