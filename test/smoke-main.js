// Smoke test: drives the real app UI and saves screenshots.
// Usage: npx electron test/smoke-main.js <outdir>
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const outDir = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'recall-smoke'));
fs.mkdirSync(outDir, { recursive: true });
// Isolated data folder so the user's real collection is never touched.
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'recall-smoke-data-')));

const errors = [];
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('console-message', (e) => {
    const level = e.level ?? e.params?.level;
    if (level === 'error' || level === 3) errors.push(e.message ?? e.params?.message);
  });
  win.webContents.on('preload-error', (_ev, p, err) => errors.push(`preload: ${err}`));
  win.webContents.once('did-finish-load', () => run(win).catch((err) => { errors.push(String(err)); finish(); }));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = (win, code) => win.webContents.executeJavaScript(code);
const key = (win, k) => js(win, `document.body.dispatchEvent(new KeyboardEvent('keydown', {key: ${JSON.stringify(k)}, bubbles: true}))`);

async function shot(win, name) {
  await sleep(350);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG());
}

async function run(win) {
  await sleep(800);
  // Open the cardiovascular pharmacy deck.
  await js(win, `[...document.querySelectorAll('[data-nav=deck]')].find(e => e.textContent.includes('Cardiovascular')).click()`);
  await shot(win, '1-overview');
  await key(win, 'Enter');
  await shot(win, '2-study-front');
  await key(win, ' ');
  await shot(win, '3-study-back');
  await key(win, '3');
  await key(win, ' ');
  await key(win, '1');
  const after = await js(win, `document.querySelector('.study-counts').innerText.replace(/\\s+/g,' ')`);
  await js(win, `document.querySelector('[data-nav=browse]').click()`);
  await js(win, `document.querySelector('tbody tr').click()`);
  await shot(win, '4-browse');
  await js(win, `document.querySelector('[data-nav=stats]').click()`);
  await shot(win, '5-stats');
  await js(win, `document.querySelector('[data-act=new-deck]').click()`);
  await shot(win, '6-modal');
  const summary = await js(win, `({decks: document.querySelectorAll('[data-nav=deck]').length, rows: 0})`);
  console.log('SMOKE decks:', summary.decks, '| counts after 2 answers:', after);
  finish();
}

function finish() {
  console.log(errors.length ? `SMOKE ERRORS:\n${errors.join('\n')}` : 'SMOKE OK (no console errors)');
  console.log('Screenshots in', outDir);
  app.exit(errors.length ? 1 : 0);
}

require('../main.js');
