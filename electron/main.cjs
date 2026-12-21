'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { InnerTalkDB, METHODS } = require('./db.cjs');

protocol.registerSchemesAsPrivileged([
  { scheme: 'attach', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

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

/* ---- attachments: binary files live in userData/attachments, DB holds references ---- */
let attachmentsDir = null;
const MIME_BY_EXT = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown',
};
function safeStoredName(name) {
  return String(name || '').split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g, '') || null;
}
function attachmentPath(storedName) {
  const safe = safeStoredName(storedName);
  return safe ? path.join(attachmentsDir, safe) : null;
}
function pruneOrphanAttachments() {
  if (!attachmentsDir || !fs.existsSync(attachmentsDir)) return;
  const referenced = new Set(db.getBootstrap().attachments.map(a => a.stored_name));
  for (const f of fs.readdirSync(attachmentsDir)) {
    if (!referenced.has(f)) { try { fs.unlinkSync(path.join(attachmentsDir, f)); } catch { /* ignore */ } }
  }
}
async function pickAttachments() {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'إرفاق ملفات', properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'صور وPDF وملفات', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'pdf', 'txt', 'md'] },
      { name: 'الكل', extensions: ['*'] },
    ],
  });
  if (canceled) return [];
  const out = [];
  for (const src of filePaths) {
    const stat = fs.statSync(src);
    const ext = path.extname(src).toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 10);
    const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
    const stored_name = `${crypto.randomUUID()}${ext}`;
    fs.copyFileSync(src, path.join(attachmentsDir, stored_name));
    out.push({
      kind: mime.startsWith('image/') ? 'image' : ext === '.pdf' ? 'pdf' : 'file',
      filename: path.basename(src), stored_name, mime, size_bytes: stat.size,
    });
  }
  return out;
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
  attachmentsDir = path.join(userDataDir, 'attachments');
  fs.mkdirSync(attachmentsDir, { recursive: true });
  const dbPath = path.join(userDataDir, 'innertalk.sqlite');
  db = new InnerTalkDB(dbPath);
  await db.init();
  pruneOrphanAttachments();

  protocol.handle('attach', (request) => {
    const u = new URL(request.url);
    // Support both attach://<stored_name> (name as host) and attach:///<stored_name>.
    const segments = decodeURIComponent(u.hostname + u.pathname).split(/[\\/]/).filter(Boolean);
    const name = segments[segments.length - 1] || '';
    const file = attachmentPath(name);
    if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  ipcMain.handle('innertalk:invoke', async (_e, method, args) => {
    if (method === 'pickAttachments') return pickAttachments();
    if (method === 'discardAttachment') {
      const file = attachmentPath(args?.stored_name);
      if (file && fs.existsSync(file)) fs.unlinkSync(file);
      return true;
    }
    if (method === 'openAttachment') {
      const file = attachmentPath(args?.stored_name);
      if (!file || !fs.existsSync(file)) return 'الملف غير موجود';
      return shell.openPath(file);
    }
    if (method === 'clearAll') {
      const result = db.clearAll();
      for (const f of fs.readdirSync(attachmentsDir)) { try { fs.unlinkSync(path.join(attachmentsDir, f)); } catch { /* ignore */ } }
      return result;
    }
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
