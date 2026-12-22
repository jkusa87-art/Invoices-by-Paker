/* Próba na prawdziwym środowisku TESTOWYM KSeF. Same zmyślone dane, losowe NIP-y. Uruchomienie: npm run test:ksef */
const fs = require('fs'), os = require('os'), path = require('path'), a = require('assert/strict');
const R = require('../lib/rachunek'), { Magazyn } = require('../lib/magazyn'), { Usluga } = require('../lib/usluga');
const nip = () => { for (;;) { const n = '1' + String(Math.floor(1e8 + Math.random() * 9e8)) ; if (n.length === 10 && R.nipOk(n)) return n; } };
const program = (n, nazwa) => {
  const u = new Usluga({ magazyn: new Magazyn(fs.mkdtempSync(path.join(os.tmpdir(), 'fv-'))), srodowisko: 'test', sejf: { szyfruj: (t) => t, odszyfruj: (t) => t }, dzis: () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date()) });
  u.firma({ ...u.d.firma, nip: n, nazwa, adres1: 'ul. Zmyślona 1', adres2: '00-001 Warszawa', vat: true }); u.certyfikatTestowy(); return u;
};
const krok = async (t, f) => { const s = Date.now(); try { const w = await f(); console.log(`PASS ${t} (${Date.now() - s} ms)${w ? ' ' + w : ''}`); return true; } catch (e) { console.log(`FAIL ${t}: ${e.message}${e.tresc ? '\n     ' + e.tresc.slice(0, 800) : ''}${e.powod ? '\n     ' + e.powod : ''}`); process.exitCode = 1; return false; } };
(async () => {
  const S = nip(), N = nip(), u = program(S, 'Firma Zmyślona Próba'), k = program(N, 'Odbiorca Zmyślony');
  const nab = { typ: 'nip', nip: N, nazwa: 'Odbiorca Zmyślony', adres1: 'ul. Próbna 2', adres2: '30-001 Kraków' };
  const nowa = (x = {}) => u.szkic({ ...u.nowa(), nabywca: nab, pozycje: [{ nazwa: 'Usługa próbna', jm: 'szt.', ilosc: '1', cena: '100', stawka: '23' }, { nazwa: 'Książka', jm: 'szt.', ilosc: '3', cena: '10,333', stawka: '5' }], ...x });
  const przyjeta = async (id, tryb) => { let w = tryb === 'doslij' ? await u.doslij(id) : await u.wystaw(id, 'online'); for (let i = 0; i < 6 && w.stan === 'czeka'; i++) w = await u.doslij(id); a.equal(w.stan, 'przyjeta', JSON.stringify(w)); return w.numer; };
  if (!(await krok('logowanie certyfikatem do prób', () => u.sprawdzPolaczenie()))) return;
  let id;
  if (!(await krok('faktura VAT', () => przyjeta(id = nowa())))) return;
  await krok('UPO', () => { a.ok(u.m.dajPlik('upo', id)); });
  await krok('korekta', () => { const x = u.nowaKorekta(id); x.kor.przyczyna = 'Zwrot'; x.pozycje[1].ilosc = '1'; return przyjeta(u.szkic(x)); });
  await krok('korekta do zera', () => { const x = u.nowaKorekta(id); x.kor.przyczyna = 'Pomyłka'; x.pozycje.forEach((p) => { p.ilosc = '0'; }); return przyjeta(u.szkic(x)); });
  await krok('ceny brutto, opłacona', () => { const x = u.nowa(); x.platnosc.oplacona = true; return przyjeta(nowa({ ceny: 'brutto', platnosc: x.platnosc })); });
  await krok('zwolniona z VAT, osoba prywatna', () => przyjeta(nowa({ nabywca: { typ: 'brak', nazwa: 'Jan Zmyślony' }, pozycje: [{ nazwa: 'Usługa', jm: 'szt.', ilosc: '1', cena: '50', stawka: 'zw' }], zwolnienie: { typ: 'A', tekst: 'art. 43 ust. 1 pkt 19 ustawy o VAT' } })));
  await krok('offline24 i dosłanie', async () => { const o = nowa(); a.equal((await u.wystaw(o, 'offline')).stan, 'offline'); return przyjeta(o, 'doslij'); });
  await krok('ponowna wysyłka nie tworzy dubla', async () => { const f = u.daj(id), xml = u.m.dajPlik('xml', id), w = await u.klient.wyslij(xml); a.equal(w.stan, 'przyjeta', JSON.stringify(w)); a.equal(w.numerKsef, f.ksef.numer); });
  await krok('pobranie faktur kosztowych', async () => { let n = 0; for (let i = 0; i < 12 && !n; i++) { n = await k.pobierzKoszty(); if (!n) await new Promise((r) => setTimeout(r, 15000)); } a.ok(n > 0, 'brak faktur po 3 minutach'); const h = await k.kosztHtml(k.d.koszty[0].id); a.match(h, /Firma Zmyślona Próba/); return 'pobrano: ' + n; });
  await krok('dane firmy po NIP (wykaz VAT)', async () => { let d; try { d = await u.poNip('5260250274'); } catch (e) { if (!e.powod) throw e; return 'POMINIĘTO, wykaz niedostępny z tego serwera: ' + e.powod; } a.match(d.nazwa, /MINISTERSTWO/i); return `${d.nazwa} | ${d.adres1} | ${d.adres2}`; });
})();
