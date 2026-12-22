/* Rachunki faktury. Kwoty w groszach (liczby całkowite), mnożenie na BigInt, bez ułamków zmiennoprzecinkowych.
   Plik działa w Node i w oknie programu. */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.Rachunek = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // kod stawki z FA(3) -> opis, procent, pole netto, pole VAT
  const STAWKI = {
    '23': { opis: '23%', p: 23, n: 'P_13_1', v: 'P_14_1' },
    '8': { opis: '8%', p: 8, n: 'P_13_2', v: 'P_14_2' },
    '5': { opis: '5%', p: 5, n: 'P_13_3', v: 'P_14_3' },
    '0 KR': { opis: '0% (kraj)', p: 0, n: 'P_13_6_1' },
    '0 WDT': { opis: '0% (WDT)', p: 0, n: 'P_13_6_2' },
    '0 EX': { opis: '0% (eksport)', p: 0, n: 'P_13_6_3' },
    'zw': { opis: 'zw', p: 0, n: 'P_13_7' },
    'np I': { opis: 'np (poza krajem)', p: 0, n: 'P_13_8' },
    'np II': { opis: 'np (usługa UE, art. 100)', p: 0, n: 'P_13_9' },
  };
  const KOLEJNOSC_KODOW = ['23', '8', '5', '0 KR', '0 WDT', '0 EX', 'zw', 'np I', 'np II'];

  /** Tekst („1 234,5”) -> BigInt w skali 10^skala; null, gdy to nie liczba albo ma za dużo miejsc po przecinku. */
  function dziesietna(t, skala) {
    const s = String(t == null ? '' : t).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
    const m = /^(-?)(\d{1,13})(?:\.(\d*))?$/.exec(s);
    if (!m) return null;
    const u = (m[3] || '').replace(/0+$/, '');
    if (u.length > skala) return null;
    const w = BigInt(m[2] + u.padEnd(skala, '0'));
    return m[1] ? -w : w;
  }
  /** Zaokrąglenie „od połowy w górę” co do modułu. */
  function dziel(a, b) {
    const ujemny = (a < 0n) !== (b < 0n);
    const x = a < 0n ? -a : a, y = b < 0n ? -b : b;
    const w = (x * 2n + y) / (y * 2n);
    return ujemny ? -w : w;
  }
  const grosze = (t) => { const w = dziesietna(t, 2); return w === null ? null : Number(w); };
  const zGroszy = (g) => { const a = Math.abs(g); return (g < 0 ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0'); };
  const ladnie = (g) => { const [c, u] = zGroszy(g).split('.'); return c.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + ',' + u; };
  /** Postać do XML: bez zbędnych zer, z kropką. */
  function liczbaXml(t, skala) {
    const w = dziesietna(t, skala);
    if (w === null) return null;
    const uj = w < 0n, s = (uj ? -w : w).toString().padStart(skala + 1, '0');
    const c = s.slice(0, -skala), u = s.slice(-skala).replace(/0+$/, '');
    return (uj ? '-' : '') + c + (u ? '.' + u : '');
  }

  /** Wartość wiersza (netto albo brutto, zależnie od sposobu podawania cen). */
  function wartosc(poz) {
    const i = dziesietna(poz.ilosc, 6), c = dziesietna(poz.cena, 4);
    if (i === null || c === null) return null;
    return Number(dziel(i * c, 100000000n));
  }
  /** Podsumowanie: VAT liczony od sumy w danej stawce (art. 106e ust. 1 pkt 14 ustawy o VAT). */
  function policz(pozycje, ceny) {
    const st = {};
    const wiersze = (pozycje || []).map((p) => {
      const w = wartosc(p) || 0;
      if (STAWKI[p.stawka]) st[p.stawka] = (st[p.stawka] || 0) + w;
      return w;
    });
    const stawki = [];
    const razem = { netto: 0, vat: 0, brutto: 0 };
    for (const k of KOLEJNOSC_KODOW) {
      if (!(k in st)) continue;
      const p = STAWKI[k].p, s = st[k];
      let netto, vat;
      if (ceny === 'brutto') { vat = p ? Number(dziel(BigInt(s) * BigInt(p), BigInt(100 + p))) : 0; netto = s - vat; }
      else { netto = s; vat = p ? Number(dziel(BigInt(s) * BigInt(p), 100n)) : 0; }
      stawki.push({ stawka: k, netto, vat, brutto: netto + vat });
      razem.netto += netto; razem.vat += vat; razem.brutto += netto + vat;
    }
    return { wiersze, stawki, razem };
  }
  /** Różnica dwóch podsumowań (korekta): po minus przed. */
  function roznica(przed, po) {
    const m = {};
    for (const [zn, r] of [[-1, przed], [1, po]]) for (const s of r.stawki) {
      const c = m[s.stawka] = m[s.stawka] || { stawka: s.stawka, netto: 0, vat: 0, brutto: 0 };
      c.netto += zn * s.netto; c.vat += zn * s.vat; c.brutto += zn * s.brutto;
    }
    const z = (x) => x || 0;
    return {
      stawki: KOLEJNOSC_KODOW.filter((k) => m[k]).map((k) => m[k]),
      razem: { netto: z(po.razem.netto - przed.razem.netto), vat: z(po.razem.vat - przed.razem.vat), brutto: z(po.razem.brutto - przed.razem.brutto) },
    };
  }
  /** Kwoty dokumentu: dla korekty różnica, dla reszty zwykłe podsumowanie. */
  function kwoty(f) {
    const po = policz(f.pozycje, f.ceny);
    if (f.rodzaj !== 'KOR') return { ...po, po };
    const przed = policz(f.kor.przedPozycje, f.ceny);
    return { ...roznica(przed, po), wiersze: po.wiersze, przed, po };
  }

  function nipOk(n) {
    if (!/^[1-9]((\d[1-9])|([1-9]\d))\d{7}$/.test(n || '')) return false;
    const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
    return w.reduce((s, x, i) => s + x * +n[i], 0) % 11 === +n[9];
  }
  function rachunekOk(r) {
    const n = String(r || '').replace(/[\s-]/g, '').replace(/^PL/i, '');
    if (!/^\d{26}$/.test(n)) return false;
    let m = 0;
    for (const c of n.slice(2) + '2521' + n.slice(0, 2)) m = (m * 10 + +c) % 97;
    return m === 1;
  }

  // ── daty i terminy ──
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const zIso = (s) => { const [r, m, d] = s.split('-').map(Number); return new Date(r, m - 1, d, 12); };
  const dodajDni = (s, n) => { const d = zIso(s); d.setDate(d.getDate() + n); return iso(d); };
  function wielkanoc(r) {
    const a = r % 19, b = Math.floor(r / 100), c = r % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mies = Math.floor((h + l - 7 * m + 114) / 31), dz = ((h + l - 7 * m + 114) % 31) + 1;
    return r + '-' + String(mies).padStart(2, '0') + '-' + String(dz).padStart(2, '0');
  }
  function wolne(s) {
    const d = zIso(s).getDay();
    if (d === 0 || d === 6) return true;
    if (['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-24', '12-25', '12-26'].includes(s.slice(5))) return true;
    const w = wielkanoc(+s.slice(0, 4));
    return s === dodajDni(w, 1) || s === dodajDni(w, 60);
  }
  /** Najbliższy dzień roboczy po podanym (termin dosłania faktury offline24). */
  function nastepnyRoboczy(s) { let x = dodajDni(s, 1); while (wolne(x)) x = dodajDni(x, 1); return x; }

  // ── numeracja ──
  function numerZeWzoru(wzor, nr, data) {
    return wzor.replace('{nr}', nr).replace('{MM}', data.slice(5, 7)).replace('{RRRR}', data.slice(0, 4)).replace('{RR}', data.slice(2, 4));
  }
  function nastepnyNumer(wzor, data, zajete) {
    const z = new Set(zajete);
    const [a, b] = wzor.split('{nr}').map((x) => numerZeWzoru(x, '', data));
    let max = 0;
    for (const n of z) if (n.startsWith(a) && n.endsWith(b)) { const s = n.slice(a.length, n.length - b.length); if (/^\d+$/.test(s)) max = Math.max(max, +s); }
    return numerZeWzoru(wzor, max + 1, data);
  }

  /** Lista problemów, które blokują wystawienie. */
  function sprawdz(f, firma) {
    const b = [];
    const s = f.sprzedawca || firma || {};
    if (!nipOk(s.nip)) b.push('Uzupełnij poprawny NIP swojej firmy w Ustawieniach.');
    if (!s.nazwa || !s.adres1) b.push('Uzupełnij nazwę i adres swojej firmy w Ustawieniach.');
    if (!f.numer) b.push('Podaj numer dokumentu.');
    if (!/^\d{4}-\d\d-\d\d$/.test(f.data || '')) b.push('Podaj datę wystawienia.');
    const n = f.nabywca || {};
    if (!n.nazwa) b.push('Podaj nazwę nabywcy.');
    if (n.typ === 'nip' && !nipOk(n.nip)) b.push('NIP nabywcy jest niepoprawny.');
    if (n.typ === 'ue' && (!/^[A-Z]{2}$/.test(n.kraj || '') || !/^[0-9A-Z+*]{1,12}$/.test(n.nr || ''))) b.push('Podaj kraj i numer VAT UE nabywcy (bez prefiksu kraju w numerze).');
    if (n.typ === 'inny' && !n.nr) b.push('Podaj identyfikator nabywcy.');
    if (!n.adres1 && n.typ !== 'brak') b.push('Podaj adres nabywcy.');
    if (!(f.pozycje || []).length) b.push('Dodaj co najmniej jedną pozycję.');
    (f.pozycje || []).forEach((p, i) => {
      const w = 'Pozycja ' + (i + 1) + ': ';
      if (!String(p.nazwa || '').trim()) b.push(w + 'podaj nazwę.');
      const il = dziesietna(p.ilosc, 6), c = dziesietna(p.cena, 4);
      if (il === null || il < 0n || (il === 0n && f.rodzaj !== 'KOR')) b.push(w + 'podaj poprawną ilość.');
      if (c === null || c < 0n) b.push(w + 'podaj poprawną cenę (do 4 miejsc po przecinku).');
      if (!STAWKI[p.stawka]) b.push(w + 'wybierz stawkę VAT.');
      if (s.vat === false && p.stawka !== 'zw') b.push(w + 'firma zwolniona z VAT wystawia pozycje ze stawką „zw”.');
    });
    const maZw = (f.pozycje || []).concat(f.rodzaj === 'KOR' ? f.kor.przedPozycje : []).some((p) => p.stawka === 'zw');
    if (maZw && !(f.zwolnienie && String(f.zwolnienie.tekst || '').trim())) b.push('Podaj podstawę prawną zwolnienia z VAT.');
    if ((f.pozycje || []).some((p) => p.stawka === '0 WDT') && n.typ !== 'ue') b.push('Stawka 0% WDT wymaga nabywcy z numerem VAT UE.');
    const pl = f.platnosc || {};
    if (pl.rachunek && !rachunekOk(pl.rachunek)) b.push('Numer rachunku bankowego jest niepoprawny.');
    if (f.rodzaj === 'KOR') {
      if (!String(f.kor.przyczyna || '').trim()) b.push('Podaj przyczynę korekty.');
      const a = JSON.stringify([(f.kor.przedPozycje || []).map(kluczPozycji), kluczNabywcy(f.kor.przedNabywca || {})]);
      const c = JSON.stringify([(f.pozycje || []).map(kluczPozycji), kluczNabywcy(n)]);
      if (a === c) b.push('Korekta niczego nie zmienia. Popraw pozycje albo dane nabywcy.');
      if ((f.kor.przedNabywca || {}).nip !== n.nip || (f.kor.przedNabywca || {}).typ !== n.typ) b.push('NIP-u nabywcy nie poprawia się korektą danych. Skoryguj fakturę do zera i wystaw nową.');
    }
    return b;
  }
  const kluczPozycji = (p) => [p.nazwa, p.jm || '', String(dziesietna(p.ilosc, 6)), String(dziesietna(p.cena, 4)), p.stawka, p.gtu || '', p.pkwiu || ''].join('|');
  const kluczNabywcy = (n) => [n.typ, n.nip || '', n.kraj || '', n.nr || '', n.nazwa || '', n.adres1 || '', n.adres2 || ''].join('|');

  const zaplacono = (f) => (f.platnosci || []).reduce((s, p) => s + p.kwota, 0);
  return { STAWKI, KOLEJNOSC_KODOW, dziesietna, grosze, zGroszy, ladnie, liczbaXml, wartosc, policz, roznica, kwoty, nipOk, rachunekOk, iso, dodajDni, wolne, nastepnyRoboczy, nastepnyNumer, sprawdz, kluczPozycji, kluczNabywcy, zaplacono };
});
