const { app, BrowserWindow, Menu, shell, ipcMain, dialog, safeStorage, Notification, session } = require('electron');
const path = require('path'), fs = require('fs');
const saveDir = require('./paker-folder')('Faktury', 'Invoices'); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const { Magazyn } = require('./lib/magazyn');
const { Usluga } = require('./lib/usluga');

if (process.env.PAKER_DANE) app.setPath('userData', process.env.PAKER_DANE);
app.commandLine.appendSwitch('lang', 'pl');
let win, u;
const STRONY = /^https:\/\/((www\.)?pakersoft\.com|github\.com\/jkusa87-art|(ksef|ap-test\.ksef|ap\.ksef)\.(podatki\.gov\.pl|mf\.gov\.pl))(\/|$)/;

/** Systemowy magazyn haseł. Na Linuksie bez portfela kluczy Electron „szyfruje” jawnie, więc wtedy go nie używamy. */
function sejf() {
  if (!safeStorage.isEncryptionAvailable()) return null;
  if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') return null;
  return { szyfruj: (t) => safeStorage.encryptString(t).toString('base64'), odszyfruj: (b) => safeStorage.decryptString(Buffer.from(b, 'base64')) };
}
const nazwaPliku = (t) => String(t).replace(/[\\/:*?"<>|]+/g, '-').replace(/[^\w.\- ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+/g, '_');
async function zapiszJako(nazwa, dane, rozsz) {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(saveDir(), nazwaPliku(nazwa) + '.' + rozsz), filters: [{ name: rozsz.toUpperCase(), extensions: [rozsz] }] });
  if (r.canceled || !r.filePath) return false;
  await fs.promises.writeFile(r.filePath, dane); return true;
}
async function wUkryciu(html, fn) {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true, spellcheck: false } });
  const plik = path.join(app.getPath('temp'), `paker-faktura-${process.pid}-${Date.now()}.html`);
  try { fs.writeFileSync(plik, html, { mode: 0o600 }); await w.loadFile(plik); return await fn(w); } finally { fs.rmSync(plik, { force: true }); w.destroy(); }
}
const pdf = (html) => wUkryciu(html, (w) => w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }));
const drukuj = (html) => wUkryciu(html, (w) => new Promise((ok, zle) => w.webContents.print({ printBackground: true }, (t, p) => (t || /cancel/i.test(p || '') ? ok(t) : zle(new Error('Nie udało się wydrukować: ' + p))))));

const USLUGA = ['stan', 'firma', 'klientZapisz', 'klientUsun', 'nowa', 'nowaKorekta', 'szkic', 'usun', 'cofnij', 'wystaw', 'doslij', 'certyfikatTestowy', 'podajHaslo', 'sprawdzPolaczenie', 'pobierzKoszty', 'kosztZaplacony', 'wplata', 'wplataUsun', 'html', 'kosztHtml', 'poNip', 'produktZapisz', 'produktUsun', 'raport', 'podgladSzkicu'];
const wybor = {};
const OKNO = {
  async wybierzPlik(rodzaj, co) {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: co === 'klucz' ? [{ name: 'Klucz prywatny', extensions: ['key', 'pem'] }] : [{ name: 'Certyfikat', extensions: ['crt', 'cer', 'pem', 'der'] }] });
    if (r.canceled) return null;
    if (fs.statSync(r.filePaths[0]).size > 100000) throw new Error('Ten plik jest za duży na certyfikat lub klucz.');
    (wybor[rodzaj] = wybor[rodzaj] || {})[co] = fs.readFileSync(r.filePaths[0]);
    return path.basename(r.filePaths[0]);
  },
  dodajCertyfikat(rodzaj, haslo) {
    const w = wybor[rodzaj] || {};
    if (!w.cert || !w.klucz) throw new Error('Wybierz plik certyfikatu i plik klucza prywatnego.');
    u.certyfikatWczytaj(rodzaj, w.cert, w.klucz, haslo); delete wybor[rodzaj];
  },
  async pdf(id) { const f = u.daj(id); return zapiszJako(f.numer, await pdf(await u.html(id)), 'pdf'); },
  async drukuj(id) { return drukuj(await u.html(id)); },
  async xml(id) { const x = u.m.dajPlik('xml', id); if (!x) throw new Error('Ten dokument nie ma pliku XML.'); return zapiszJako(u.daj(id).numer, x, 'xml'); },
  async upo(id) { const x = u.m.dajPlik('upo', id); if (!x) throw new Error('Brak UPO tego dokumentu.'); return zapiszJako('UPO ' + u.daj(id).numer, x, 'xml'); },
  async kosztPdf(id) { return zapiszJako(u.koszt(id).numer, await pdf(await u.kosztHtml(id)), 'pdf'); },
  async kosztXml(id) { return zapiszJako(u.koszt(id).numer, await u.kosztXml(id), 'xml'); },
  async eksport(mies) {
    const r = await dialog.showOpenDialog(win, { title: 'Wybierz folder na pliki dla księgowej', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    const { pliki, brakXml } = await u.pliki(mies);
    let kat = path.join(r.filePaths[0], 'Faktury ' + mies); for (let n = 2; fs.existsSync(kat); n++) kat = path.join(r.filePaths[0], `Faktury ${mies} (${n})`);
    fs.mkdirSync(path.join(kat, 'xml'), { recursive: true });
    for (const p of pliki) await fs.promises.writeFile(path.join(kat, p.nazwa), p.tresc);
    shell.openPath(kat); return { ile: pliki.length, brakXml };
  },
  powiadom(ile, opis) {
    if (win.isFocused() || !Notification.isSupported()) return false;
    const n = new Notification({ title: ile === 1 ? 'Nowa faktura kosztowa' : `Nowe faktury kosztowe: ${+ile}`, body: String(opis).slice(0, 200) });
    n.on('click', () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }); n.show(); win.flashFrame(true); return true;
  },
  folder() { shell.openPath(u.m.kat); },
  strona(url) { if (STRONY.test(url)) shell.openExternal(url); },
  wersja: () => app.getVersion(),
  wznow() { try { const k = JSON.parse(fs.readFileSync(kopia(), 'utf8')); return k.brudny || Date.now() - k.kiedy < 864e5 ? k : null; } catch { return null; } },
  wznowione() { fs.rmSync(kopia(), { force: true }); },
};
/* Aktualizacja otwartego programu (wznowienie.js): niezapisany dokument i otwarty widok wracają po uruchomieniu. */
const kopia = () => path.join(app.getPath('userData'), 'wznow.json');
let wToku = 0;
async function zapiszPrace() {
  if (!win || win.isDestroyed()) return true;
  for (let i = 0; wToku && i < 60; i++) await new Promise((r) => setTimeout(r, 200)); // np. wysyłanie do KSeF
  if (wToku) return false;
  const k = await win.webContents.executeJavaScript('window.pakerZapiszPrace ? window.pakerZapiszPrace() : null'); if (!k) return false;
  fs.writeFileSync(kopia() + '.tmp', JSON.stringify({ ...k, kiedy: Date.now() }), { mode: 0o600 }); fs.renameSync(kopia() + '.tmp', kopia());
  win.webContents.session.flushStorageData(); await new Promise((r) => setTimeout(r, 1000));
  return !wToku;
}
ipcMain.handle('wolaj', async (e, nazwa, arg) => {
  if (!win || e.senderFrame !== win.webContents.mainFrame) return { blad: 'Niedozwolone wywołanie.' };
  wToku++;
  try {
    if (USLUGA.includes(nazwa)) return { ok: await u[nazwa](...arg) };
    if (Object.hasOwn(OKNO, nazwa)) return { ok: await OKNO[nazwa](...arg) };
    return { blad: 'Nieznane polecenie.' };
  } catch (err) { return { blad: err.message }; } finally { wToku--; }
});

function okno() {
  win = new BrowserWindow({ width: 1280, height: 840, minWidth: 860, minHeight: 600, title: 'Faktury by Paker', icon: path.join(__dirname, 'build', 'icon.png'), backgroundColor: '#f7fafc', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (STRONY.test(url)) shell.openExternal(url); return { action: 'deny' }; }); // dolny pasek i „Prześlij uwagi”
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('context-menu', (_e, p) => { if (p.isEditable || p.selectionText) Menu.buildFromTemplate([...(p.isEditable ? [{ role: 'cut', label: 'Wytnij' }] : []), { role: 'copy', label: 'Kopiuj' }, ...(p.isEditable ? [{ role: 'paste', label: 'Wklej' }] : [])]).popup({ window: win }); });
  win.webContents.on('will-prevent-unload', (e) => { if (dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Zamknij bez zapisywania', 'Wróć'], defaultId: 1, cancelId: 1, title: 'Faktury by Paker', message: 'Masz niezapisany dokument.' }) === 0) e.preventDefault(); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
}
Menu.setApplicationMenu(null);
if (process.platform === 'win32') app.setAppUserModelId('com.pakersoft.faktury');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    const sr = 'test'; // ta wersja pracuje wyłącznie na środowisku testowym KSeF
    try { u = new Usluga({ magazyn: new Magazyn(path.join(app.getPath('userData'), 'dane', sr)), srodowisko: sr, sejf: sejf(), ...(process.env.PAKER_KSEF_LOKALNIE && !app.isPackaged ? { api: process.env.PAKER_KSEF_LOKALNIE, odstep: 50 } : {}) }); } catch (e) {
      dialog.showErrorBox('Faktury by Paker', `Nie można odczytać danych programu.\n\n${e.message}\n\nFolder: ${path.join(app.getPath('userData'), 'dane', sr)}\nW podfolderze „kopie” są kopie z ostatnich dni. Nic nie zostało nadpisane.`);
      app.exit(1); return;
    }
    session.defaultSession.setSpellCheckerEnabled(false); // inaczej Chromium pobiera słownik z internetu
    okno();
    require('./wznowienie.js')(app, zapiszPrace);
  });
  app.on('window-all-closed', () => app.quit());
}
