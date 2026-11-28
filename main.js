const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const isMac = process.platform === 'darwin';
let win = null;

const dataDir = () => app.getPath('userData');
const dataFile = () => path.join(dataDir(), 'recall-data.json');
// Collection written by the original SwiftUI version of Recall (macOS).
const legacySwiftFile = () => path.join(dataDir(), 'collection.json');

// ---------- Data ----------

function readSeed(file) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'seed', file), 'utf8'));
}

function addSeedDecks(lib, seedDecks) {
  const existing = new Set(lib.decks.map((d) => d.name));
  const now = Date.now();
  for (const sd of seedDecks) {
    if (existing.has(sd.name)) continue;
    const deckId = crypto.randomUUID();
    lib.decks.push({ id: deckId, name: sd.name, created: now, newPerDay: 20, reviewsPerDay: 200 });
    sd.cards.forEach(([front, back], i) => {
      const t = now + i;
      lib.cards.push({
        id: crypto.randomUUID(), deckId, front, back, created: t, modified: t,
        state: 'new', due: t, interval: 0, ease: 2.5, step: 0, reps: 0, lapses: 0, suspended: false,
      });
    });
  }
  return lib;
}

function migrateSwift(src) {
  const REF = 978307200; // Swift Date reference (2001-01-01) in Unix seconds
  const t = (s) => Math.round((s + REF) * 1000);
  return {
    decks: src.decks.map((d) => ({
      id: d.id, name: d.name, created: t(d.created), newPerDay: d.newPerDay, reviewsPerDay: d.reviewsPerDay,
    })),
    cards: src.cards.map((c) => ({
      id: c.id, deckId: c.deckID, front: c.front, back: c.back, created: t(c.created), modified: t(c.modified),
      state: c.state, due: t(c.due), interval: c.interval, ease: c.ease, step: c.step,
      reps: c.reps, lapses: c.lapses, suspended: c.suspended,
    })),
    logs: (src.logs || []).map((l) => ({
      id: l.id, cardId: l.cardID, deckId: l.deckID, date: t(l.date), rating: l.rating,
      stateBefore: l.stateBefore, interval: l.interval, timeTaken: l.timeTaken,
    })),
  };
}

function loadLibrary() {
  const file = dataFile();
  if (fs.existsSync(file)) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      // Never silently overwrite an unreadable collection.
      fs.copyFileSync(file, path.join(dataDir(), `recall-data.unreadable-${Date.now()}.json`));
    }
  }
  let lib = null;
  if (fs.existsSync(legacySwiftFile())) {
    try { lib = migrateSwift(JSON.parse(fs.readFileSync(legacySwiftFile(), 'utf8'))); } catch { lib = null; }
  }
  if (!lib) lib = addSeedDecks({ decks: [], cards: [], logs: [] }, readSeed('starter.json'));
  addSeedDecks(lib, readSeed('pharmacy-y3.json'));
  writeLibrary(JSON.stringify(lib));
  return lib;
}

function writeLibrary(json) {
  fs.mkdirSync(dataDir(), { recursive: true });
  const tmp = dataFile() + '.tmp';
  fs.writeFileSync(tmp, json, 'utf8');
  fs.renameSync(tmp, dataFile());
}

// ---------- IPC ----------

const FILTERS = {
  cards: [{ name: 'Text files', extensions: ['txt', 'tsv', 'csv'] }, { name: 'All files', extensions: ['*'] }],
  json: [{ name: 'Recall backup', extensions: ['json'] }],
  txt: [{ name: 'Text', extensions: ['txt'] }],
};

ipcMain.handle('load', () => loadLibrary());
ipcMain.handle('save', (_e, json) => writeLibrary(json));
ipcMain.on('save-sync', (e, json) => {
  try { writeLibrary(json); } finally { e.returnValue = true; }
});

ipcMain.handle('open-text-file', async (_e, kind) => {
  const res = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS[kind] || FILTERS.cards });
  if (res.canceled || !res.filePaths[0]) return null;
  const file = res.filePaths[0];
  const buf = fs.readFileSync(file);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = buf.toString('latin1'); }
  return { name: path.basename(file, path.extname(file)), text: text.replace(/^\uFEFF/, '') };
});

ipcMain.handle('save-text-file', async (_e, defaultName, text, kind) => {
  const res = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: FILTERS[kind] || FILTERS.txt,
  });
  if (res.canceled || !res.filePath) return false;
  fs.writeFileSync(res.filePath, text, 'utf8');
  return true;
});

// ---------- Window & menu ----------

function send(action) {
  if (win) win.webContents.send('menu', action);
}

function buildMenu() {
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Add Card…', accelerator: 'CmdOrCtrl+N', click: () => send('add-card') },
        { label: 'New Deck…', accelerator: 'CmdOrCtrl+Shift+N', click: () => send('new-deck') },
        { type: 'separator' },
        { label: 'Import Cards…', accelerator: 'CmdOrCtrl+Shift+I', click: () => send('import') },
        { label: 'Export Deck…', accelerator: 'CmdOrCtrl+Shift+E', click: () => send('export') },
        { type: 'separator' },
        { label: 'Back Up Collection…', click: () => send('backup') },
        { label: 'Restore From Backup…', click: () => send('restore') },
        { label: 'Show Data Folder', click: () => shell.openPath(dataDir()) },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => send('undo') },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Decks', accelerator: 'CmdOrCtrl+1', click: () => send('go-decks') },
        { label: 'Browse', accelerator: 'CmdOrCtrl+2', click: () => send('go-browse') },
        { label: 'Statistics', accelerator: 'CmdOrCtrl+3', click: () => send('go-stats') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { label: 'Developer Tools', accelerator: 'Alt+CmdOrCtrl+I', click: () => win && win.webContents.toggleDevTools() },
      ],
    },
    ...(isMac ? [{ role: 'windowMenu' }] : []),
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    title: 'Recall',
    backgroundColor: '#1e1e20',
    show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Links on cards open in the default browser; the app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
  win.on('closed', () => { win = null; });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    buildMenu();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => app.quit());
}
