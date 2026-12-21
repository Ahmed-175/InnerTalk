'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { InnerTalkDB, METHODS } = require('./db.cjs');

const isDev = !app.isPackaged && process.env.INNERTALK_DEV === '1';
const rootDir = path.join(__dirname, '..');

let db = null;
let mainWindow = null;
let splashWindow = null;

function iconPath() {
  const candidates = [
    path.join(rootDir, 'public', 'icon.png'),
    path.join(rootDir, 'dist', 'icon.png'),
    path.join(rootDir, 'assets', 'Mindful Writing Head Icon.png'),
  ];
  return candidates.find(p => fs.existsSync(p)) || null;
}

function pageUrl(file) {
  if (isDev) return `http://localhost:5173/${file}`;
  return path.join(rootDir, 'dist', file);
}

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 460, height: 560, frameless: true, resizable: false, center: true,
    backgroundColor: '#faf7f0', show: false,
    icon: iconPath() || undefined,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  splashWindow.once('ready-to-show', () => splashWindow.show());
  const url = pageUrl('splash.html');
  if (typeof url === 'string' && url.startsWith('http')) splashWindow.loadURL(url);
  else splashWindow.loadFile(url);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440, height: 900, minWidth: 980, minHeight: 640,
    backgroundColor: '#faf7f0', show: false, title: 'InnerTalk',
    icon: iconPath() || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
    },
  });
  mainWindow.once('ready-to-show', () => {
    if (splashWindow) {
      splashWindow.webContents.executeJavaScript("document.body.classList.add('fade-out')").catch(() => {});
      setTimeout(() => { splashWindow.close(); splashWindow = null; }, 450);
    }
    mainWindow.show();
    mainWindow.focus();
    const shot = process.env.INNERTALK_SCREENSHOT;
    if (shot) {
      setTimeout(async () => {
        try {
          const evalJs = process.env.INNERTALK_EVAL;
          if (evalJs) {
            await mainWindow.webContents.executeJavaScript(evalJs).catch(e => console.error('eval failed', e));
            await new Promise(r => setTimeout(r, 900));
          }
          const img = await mainWindow.webContents.capturePage();
          fs.writeFileSync(shot, img.toPNG());
        } catch (e) { console.error('screenshot failed', e); }
        app.quit();
      }, Number(process.env.INNERTALK_SCREENSHOT_DELAY || 2500));
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  const url = pageUrl('index.html');
  const hash = process.env.INNERTALK_HASH || '';
  if (typeof url === 'string' && url.startsWith('http')) mainWindow.loadURL(hash ? `${url}#${hash}` : url);
  else mainWindow.loadFile(url, hash ? { hash } : {});
}

app.whenReady().then(async () => {
  const userDataDir = process.env.INNERTALK_USERDATA || app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  const dbPath = path.join(userDataDir, 'innertalk.sqlite');
  db = new InnerTalkDB(dbPath);
  await db.init();

  ipcMain.handle('innertalk:invoke', async (_e, method, args) => {
    if (method === 'backupDb') {
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'حفظ نسخة احتياطية', defaultPath: 'innertalk-backup.sqlite', filters: [{ name: 'SQLite', extensions: ['sqlite'] }],
      });
      if (canceled || !filePath) return { saved: false };
      fs.writeFileSync(filePath, db.backupBytes());
      return { saved: true, filePath };
    }
    if (!METHODS.includes(method)) throw new Error(`Unknown method: ${method}`);
    return db[method](args || {});
  });

  createSplash();
  createMainWindow();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!mainWindow) createMainWindow(); });
