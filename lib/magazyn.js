'use strict';
/* Dane w jednym pliku JSON na środowisko; zapis atomowy i kopia z każdego dnia (ostatnie 30). */
const fs = require('fs'), path = require('path');
const pusty = () => ({ wersja: 1, firma: { nip: '', nazwa: '', adres1: '', adres2: '', email: '', telefon: '', miejsce: '', rachunek: '', bank: '', vat: true, zwTyp: 'A', zwTekst: 'art. 113 ust. 1 i 9 ustawy o VAT', wzorFV: 'FV/{nr}/{MM}/{RRRR}', wzorKOR: 'KOR/{nr}/{MM}/{RRRR}', wzorPRO: 'PRO/{nr}/{MM}/{RRRR}' }, klienci: [], faktury: [], koszty: [], produkty: [], kosztyOd: null, certyfikaty: {} });
class Magazyn {
  constructor(katalog) {
    this.kat = katalog; this.plik = path.join(katalog, 'dane.json');
    for (const k of ['xml', 'upo', 'kopie']) fs.mkdirSync(path.join(katalog, k), { recursive: true });
    if (fs.existsSync(this.plik)) this.d = JSON.parse(fs.readFileSync(this.plik, 'utf8')); // uszkodzony plik = błąd, nigdy ciche „zaczynamy od zera”
    else this.d = pusty();
    this.d.produkty = this.d.produkty || [];
    this.d.firma = { ...pusty().firma, ...this.d.firma };
  }
  atomowo(plik, tresc) {
    const t = plik + '.nowy', h = fs.openSync(t, 'w', 0o600);
    try { fs.writeSync(h, tresc); fs.fsyncSync(h); } finally { fs.closeSync(h); }
    fs.renameSync(t, plik);
  }
  zapisz() {
    if (fs.existsSync(this.plik)) {
      const kopia = path.join(this.kat, 'kopie', new Date().toISOString().slice(0, 10) + '.json');
      if (!fs.existsSync(kopia)) {
        fs.copyFileSync(this.plik, kopia);
        const l = fs.readdirSync(path.join(this.kat, 'kopie')).filter((n) => n.endsWith('.json')).sort();
        for (const n of l.slice(0, -30)) fs.unlinkSync(path.join(this.kat, 'kopie', n));
      }
    }
    this.atomowo(this.plik, JSON.stringify(this.d));
  }
  nazwa(id) { if (!/^[\w-]+$/.test(id)) throw new Error('Zły identyfikator.'); return id + '.xml'; }
  dajPlik(k, id) { const p = path.join(this.kat, k, this.nazwa(id)); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
  zapiszPlik(k, id, t) { this.atomowo(path.join(this.kat, k, this.nazwa(id)), t); }
}
module.exports = { Magazyn };
