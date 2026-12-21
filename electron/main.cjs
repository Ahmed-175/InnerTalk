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

const ANALYSIS_PROMPTS = {
  message: 'حلّل الفكرة الرئيسية في هذه الرسالة، واتساقها المنطقي، والافتراضات الخفية، ونقاط القوة والضعف في الاستدلال، وأي تناقضات أو مغالطات منطقية محتملة، ووجهات نظر بديلة. لا تخلط بين التعبير العاطفي والخطأ المنطقي. اكتب بالعربية.',
  branch: 'لخّص هذا الفرع: السؤال الأصلي، والحجج التي استُكشفت، والاستنتاجات، والافتراضات التي تم تحدّيها، والأسئلة غير المحلولة. اكتب بالعربية.',
  conversation: 'لخّص هذه المحادثة: المواضيع الرئيسية، والرؤى المهمة، وجودة الاستدلال، والتناقضات، والأسئلة غير المجابة، ومجالات مقترحة لمزيد من الاستكشاف. اكتب بالعربية.',
};

/**
 * Optional AI analysis. Never fabricates: if no provider is configured in
 * Settings (Settings → ai_endpoint, ai_model), returns { available:false }.
 * The endpoint must be OpenAI-compatible (POST {model, messages}).
 */
async function requestAnalysis({ scopeType, scopeId }) {
  const ctx = db.getAnalysisContext(scopeType, scopeId);
  if (!ctx || !ctx.messages.length) return { available: false, reason: 'لا توجد رسائل لتحليلها بعد.' };
  const settings = db.getBootstrap().settings;
  const endpoint = (settings.ai_endpoint || '').trim();
  const model = (settings.ai_model || '').trim();
  if (!endpoint || !model) {
    return { available: false, reason: 'لم يتم إعداد مزوّد ذكاء اصطناعي محلي. يمكنك إضافة تحليل يدوي، أو Configure endpoint/model في الإعدادات.' };
  }
  const key = (settings.ai_api_key || '').trim();
  const transcript = ctx.messages
    .map(m => `${m.sender === 'me' ? 'أنا (Me)' : 'نفسي (Myself)'}: ${m.content}`)
    .join('\n\n');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: ANALYSIS_PROMPTS[scopeType] || ANALYSIS_PROMPTS.message },
        { role: 'user', content: `العنوان: ${ctx.title}\n\n${transcript}` },
      ],
    }),
  });
  if (!res.ok) return { available: false, reason: `المزوّد ردّ بخطأ ${res.status}. لم يتم حفظ أي تحليل.` };
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) return { available: false, reason: 'ردّ المزوّد فارغ. لم يتم حفظ أي تحليل.' };
  const id = db.createAnalysis({ scopeType, scopeId, content, provider: `ai:${model}` });
  return { available: true, id, content };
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
    if (method === 'requestAnalysis') return requestAnalysis(args || {});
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
