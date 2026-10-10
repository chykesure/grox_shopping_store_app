const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execSync } = require('child_process');

const APP_NAME = 'Grox Shopping Store';
const SERVER_PORT = 3100;
const isDev = !app.isPackaged;

let logFile;
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    if (logFile) fs.appendFileSync(logFile, line);
  } catch { }
  console.log(line.trim());
}

function getAppPaths() {
  const userData = app.getPath('userData');
  const dbDir = path.join(userData, 'db');
  const dbPath = path.join(dbDir, 'custom.db');
  const envPath = path.join(userData, '.env');

  let standaloneDir;
  let prismaDir;

  if (isDev) {
    standaloneDir = path.join(__dirname, '..', '.next', 'standalone');
    prismaDir = path.join(__dirname, '..', 'prisma');
  } else {
    standaloneDir = path.join(__dirname, '..', 'standalone');
    prismaDir = path.join(process.resourcesPath, 'prisma');
  }

  return { userData, dbDir, dbPath, envPath, standaloneDir, prismaDir };
}

function restoreNodeModules() {
  const { standaloneDir } = getAppPaths();
  const nmDir = path.join(standaloneDir, 'node_modules');
  const nmRenamed = path.join(standaloneDir, '_nm');

  if (fs.existsSync(nmRenamed) && !fs.existsSync(nmDir)) {
    log('Restoring _nm -> node_modules...');
    fs.renameSync(nmRenamed, nmDir);
    log('node_modules restored successfully');
  } else if (fs.existsSync(nmRenamed) && fs.existsSync(nmDir)) {
    log('Cleaning up leftover _nm...');
    try { fs.rmSync(nmRenamed, { recursive: true, force: true }); } catch { }
  } else if (!fs.existsSync(nmRenamed) && !fs.existsSync(nmDir)) {
    log('WARNING: Neither _nm nor node_modules found!');
  } else {
    log('node_modules already exists');
  }

  const nextModule = path.join(nmDir, 'next');
  log(`'next' module accessible: ${fs.existsSync(nextModule)}`);
}

function setupEnvironment() {
  const { dbDir, dbPath, envPath } = getAppPaths();

  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
    log(`Created database directory: ${dbDir}`);
  }

  const dbUrl = `file:${dbPath.replace(/\\/g, '/')}`;
  process.env.DATABASE_URL = dbUrl;
  log(`DATABASE_URL = ${dbUrl}`);

  process.env.DISABLE_LOCKOUT = 'true';

  let jwtSecret = '';
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf-8');
    const match = envContent.match(/JWT_SECRET=(.+)/);
    if (match) jwtSecret = match[1].trim();
  }
  if (!jwtSecret || jwtSecret === 'replace-with-your-secret-here') {
    const crypto = require('crypto');
    jwtSecret = crypto.randomBytes(32).toString('hex');
    // ↓↓↓ THIS LINE — add AUTH_SECRET ↓↓↓
    const envLine = `JWT_SECRET=${jwtSecret}\nAUTH_SECRET=${jwtSecret}\nDATABASE_URL=${dbUrl}\nDISABLE_LOCKOUT=true\n`;
    fs.writeFileSync(envPath, envLine, 'utf-8');
    log(`Generated new JWT_SECRET and saved to ${envPath}`);
  }
  // ↓↓↓ THESE LINES — add AUTH_SECRET ↓↓↓
  process.env.JWT_SECRET = jwtSecret;
  process.env.AUTH_SECRET = jwtSecret;    // ← ADD THIS LINE
  log('JWT_SECRET loaded');
  log('AUTH_SECRET loaded');              // ← ADD THIS LINE

  if (!fs.existsSync(dbPath)) {
    const { prismaDir } = getAppPaths();
    const bundledDb = path.join(prismaDir, 'seed-data', 'custom.db');
    if (fs.existsSync(bundledDb)) {
      fs.copyFileSync(bundledDb, dbPath);
      log(`Copied bundled database to ${dbPath}`);
    } else {
      log('No bundled database found');
    }
  }
}

function setupPrisma() {
  const { prismaDir, standaloneDir } = getAppPaths();

  const standalonePrismaDir = path.join(standaloneDir, 'prisma');
  if (!fs.existsSync(standalonePrismaDir)) {
    fs.mkdirSync(standalonePrismaDir, { recursive: true });
  }

  const schemaSrc = path.join(prismaDir, 'schema.prisma');
  const schemaDest = path.join(standalonePrismaDir, 'schema.prisma');
  if (fs.existsSync(schemaSrc) && !fs.existsSync(schemaDest)) {
    fs.copyFileSync(schemaSrc, schemaDest);
    log('Copied prisma schema');
  }

  const standaloneDbDir = path.join(standalonePrismaDir, 'db');
  if (!fs.existsSync(standaloneDbDir)) {
    fs.mkdirSync(standaloneDbDir, { recursive: true });
  }

  const migrationsSrc = path.join(prismaDir, 'migrations');
  const migrationsDest = path.join(standalonePrismaDir, 'migrations');
  if (fs.existsSync(migrationsSrc) && !fs.existsSync(migrationsDest)) {
    fs.cpSync(migrationsSrc, migrationsDest, { recursive: true });
    log('Copied prisma migrations');
  }

  try {
    const prismaBin = findPrismaBinary(standaloneDir);
    if (prismaBin) {
      log(`Running prisma db push...`);
      execSync(`"${prismaBin}" db push --schema="${schemaDest}" --accept-data-loss`, {
        cwd: standaloneDir,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DATABASE_URL: process.env.DATABASE_URL },
        stdio: 'pipe',
        timeout: 60000,
      });
      log('Prisma db push completed');
    }
  } catch (err) {
    log(`Prisma db push warning: ${err.message}`);
  }
}

function findPrismaBinary(baseDir) {
  const possiblePaths = [
    path.join(baseDir, 'node_modules', '.bin', 'prisma'),
    path.join(baseDir, 'node_modules', 'prisma', 'build', 'index.js'),
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  if (process.platform === 'win32') {
    for (const p of possiblePaths) {
      if (fs.existsSync(p + '.cmd')) return p + '.cmd';
    }
  }
  log('Could not find prisma binary - skipping prisma setup');
  return null;
}

let serverProcess = null;

function startServer() {
  const { standaloneDir } = getAppPaths();
  const serverPath = path.join(standaloneDir, 'server.js');

  if (!fs.existsSync(serverPath)) {
    throw new Error(`Server not found at: ${serverPath}`);
  }

  log(`Starting Next.js server from: ${serverPath}`);
  log(`CWD: ${standaloneDir}`);

  const nmDir = path.join(standaloneDir, 'node_modules');
  if (fs.existsSync(nmDir)) {
    const dirs = fs.readdirSync(nmDir);
    log(`node_modules has ${dirs.length} entries, includes 'next': ${dirs.includes('next')}`);
  } else {
    log('WARNING: No node_modules in standalone!');
  }

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(SERVER_PORT),
    HOSTNAME: '127.0.0.1',
    ELECTRON_RUN_AS_NODE: '1',
  };

  serverProcess = spawn(process.execPath, [serverPath], {
    cwd: standaloneDir,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  serverProcess.stdout.on('data', (data) => log(`[server] ${data.toString().trim()}`));
  serverProcess.stderr.on('data', (data) => log(`[server:err] ${data.toString().trim()}`));
  serverProcess.on('error', (err) => log(`Server error: ${err.message}`));
  serverProcess.on('exit', (code, signal) => {
    log(`Server exited code=${code} signal=${signal}`);
    serverProcess = null;
  });

  return serverProcess;
}

function waitForServer(maxAttempts = 90, interval = 1000) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    function check() {
      attempts++;
      const http = require('http');
      const req = http.request(
        { hostname: '127.0.0.1', port: SERVER_PORT, path: '/', method: 'GET', timeout: 3000 },
        (res) => {
          res.resume();
          log(`Server ready after ${attempts} attempts`);
          resolve(true);
        }
      );
      req.on('error', () => {
        if (attempts >= maxAttempts) {
          reject(new Error(`Server not ready after ${maxAttempts} attempts. Check: ${logFile}`));
          return;
        }
        setTimeout(check, interval);
      });
      req.on('timeout', () => {
        req.destroy();
        if (attempts >= maxAttempts) {
          reject(new Error(`Server not ready after ${maxAttempts} attempts. Check: ${logFile}`));
          return;
        }
        setTimeout(check, interval);
      });
      req.end();
    }
    check();
  });
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: APP_NAME,
    icon: getIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${SERVER_PORT}`);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    log('Window shown');
  });

  if (isDev) mainWindow.webContents.openDevTools();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    require('electron/shell').openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.setMenuBarVisibility(false);
}

function getIconPath() {
  const iconDir = isDev
    ? path.join(__dirname, '..', 'public')
    : path.join(process.resourcesPath, 'public');
  for (const ext of ['png', 'ico']) {
    const iconPath = path.join(iconDir, `icon.${ext}`);
    if (fs.existsSync(iconPath)) return iconPath;
  }
  return undefined;
}

app.whenReady().then(async () => {
  try {
    logFile = path.join(app.getPath('userData'), 'electron.log');
    log(`=== ${APP_NAME} Starting ===`);
    log(`isDev: ${isDev}`);
    log(`platform: ${process.platform}`);
    log(`userData: ${app.getPath('userData')}`);
    log(`resourcesPath: ${process.resourcesPath}`);
    log(`execPath: ${process.execPath}`);

    const { standaloneDir, prismaDir } = getAppPaths();
    log(`standaloneDir: ${standaloneDir}`);
    log(`prismaDir: ${prismaDir}`);
    log(`standalone exists: ${fs.existsSync(standaloneDir)}`);
    log(`_nm exists: ${fs.existsSync(path.join(standaloneDir, '_nm'))}`);
    log(`node_modules exists: ${fs.existsSync(path.join(standaloneDir, 'node_modules'))}`);
    log(`server.js exists: ${fs.existsSync(path.join(standaloneDir, 'server.js'))}`);

    restoreNodeModules();
    setupEnvironment();
    setupPrisma();

    if (isDev) {
      log('Dev mode - assuming server on port 3000');
    } else {
      startServer();
      log('Waiting for server...');
      await waitForServer();
    }

    createWindow();
    log('App started successfully');
  } catch (err) {
    log(`FATAL: ${err.message}\n${err.stack}`);
    const { dialog } = require('electron');
    dialog.showErrorBox('Application Error', `Failed to start: ${err.message}\n\nLog: ${logFile || 'N/A'}`);
    app.quit();
  }
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

app.on('before-quit', () => {
  if (serverProcess) {
    log('Shutting down server...');
    try {
      serverProcess.kill('SIGTERM');
      if (process.platform === 'win32') {
        try {
          process.kill(serverProcess.pid, 0);
          execSync(`taskkill /pid ${serverProcess.pid} /T /F`, { stdio: 'ignore' });
        } catch { }
      }
    } catch { }
    serverProcess = null;
  }
});

process.on('uncaughtException', (err) => log(`Uncaught: ${err.message}`));
process.on('unhandledRejection', (r) => log(`Unhandled: ${r}`));