'use strict';
// Aktualizacja otwartego programu: prośba o zamknięcie, zapis niezapisanego dokumentu i powrót do niego. Uruchomienie: xvfb-run -a node test/wznowienie.cjs
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('node:assert/strict'), { spawn } = require('child_process');
if (!process.versions.electron) {
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'paker-faktury-')), krok = (n) => new Promise((ok) => { spawn(require('electron'), ['--no-sandbox', __filename, n], { stdio: 'inherit', env: { ...process.env, PAKER_DANE: kat, PAKER_WZNOWIENIE: path.join(kat, 'prosby') } }).on('exit', ok); });
  (async () => { for (const n of ['odmowa', 'faktura', 'powrot', 'ustawienia', 'powrot-ustawienia', 'pusto']) { assert.equal(await krok(n), 0, 'krok: ' + n); console.log('✓', n); } fs.rmSync(kat, { recursive: true, force: true }); })().catch((e) => { console.error(e.message); process.exit(1); });
} else {
  const { app, BrowserWindow } = require('electron'), kat = process.env.PAKER_DANE, krok = process.argv.at(-1), kopia = path.join(kat, 'wznow.json'), id = path.basename(process.execPath).replace(/\.exe$/i, ''), sleep = (n) => new Promise((r) => setTimeout(r, n));
  setTimeout(() => { console.error('za długo'); app.exit(9); }, 60000); const czekaj = async (f, co) => { for (let i = 0; i < 300; i++) { try { if (await f()) return; } catch { /* jeszcze nie */ } await sleep(60); } throw new Error('czas minął: ' + co); };
  require('../main.js');
  app.whenReady().then(async () => {
    const okno = () => BrowserWindow.getAllWindows()[0]; await czekaj(okno, 'okno'); const js = (s) => okno().webContents.executeJavaScript(s); await czekaj(() => js('!!S&&!!document.querySelector("#tresc h1")'), 'program'); await sleep(500);
    const prosba = () => { const f = path.join(process.env.PAKER_WZNOWIENIE, id + '-1.zamknij'); fs.writeFileSync(f, ''); return f; }, wpisz = (s, w) => js(`{const x=document.querySelector(${JSON.stringify(s)});x.value=${JSON.stringify(w)};x.oninput?x.oninput({target:x}):x.dispatchEvent(new Event('input',{bubbles:true}))}`), pole = (s) => js(`document.querySelector(${JSON.stringify(s)}).value`);
    if (krok === 'odmowa') { await js('void potwierdz("Pytanie","?","Tak")'); const f = prosba(); await czekaj(() => !fs.existsSync(f), 'odmowa'); await sleep(1500); assert.ok(!fs.existsSync(kopia)); app.exit(0); }
    else if (krok === 'faktura') { await js('wolaj("nowa","VAT").then(f=>idz("edytor",f))'); await czekaj(() => js('!!zywy'), 'edytor'); await wpisz('#nn', 'Żółta Łódź'); await wpisz('#poz [data-k=nazwa]', 'Naprawa'); await wpisz('#poz [data-k=cena]', '123,45'); await wpisz('#uw', 'Pilne'); prosba(); }
    else if (krok === 'powrot') {
      await czekaj(() => js('widok==="edytor"&&brudny'), 'dokument wrócił'); assert.equal(await pole('#nn'), 'Żółta Łódź'); assert.equal(await pole('#poz [data-k=nazwa]'), 'Naprawa'); assert.equal(await pole('#poz [data-k=cena]'), '123,45'); assert.equal(await pole('#uw'), 'Pilne'); await czekaj(() => !fs.existsSync(kopia), 'posprzątane');
      await js('document.querySelector("#zapisz").click()'); await czekaj(() => js('widok==="faktury"&&S.faktury.length===1&&!brudny'), 'szkic zapisany'); app.exit(0);
    } else if (krok === 'ustawienia') { await js('idz("ustawienia")'); await wpisz('[data-p=nazwa]', 'Moja Firma'); await js('{const v=document.querySelector("[data-p=vat]");v.value="0";v.dispatchEvent(new Event("input",{bubbles:true}))}'); assert.equal(await js('brudny'), true); prosba(); }
    else if (krok === 'powrot-ustawienia') { await czekaj(() => js('widok==="ustawienia"&&brudny'), 'ustawienia wróciły'); assert.equal(await pole('[data-p=nazwa]'), 'Moja Firma'); assert.equal(await pole('[data-p=vat]'), '0'); assert.equal(await js('document.querySelector("#fz").hidden'), false); await czekaj(() => !fs.existsSync(kopia), 'posprzątane'); app.exit(0); }
    else { assert.equal(await js('brudny'), false); app.exit(0); }
  }).catch((e) => { console.error(e); app.exit(1); });
}
