'use strict';
/* Zasady programu: co wolno zrobić z dokumentem i w jakiej kolejności. Bez zależności od Electrona. */
const crypto = require('crypto');
const R = require('./rachunek'), F = require('./fa3'), P = require('./podpis');
const { Ksef, SRODOWISKA } = require('./ksef');
const { fakturaHtml, zXml } = require('./druk');
const POLA = ['id', 'rodzaj', 'numer', 'numerAuto', 'dataSprzedazy', 'miejsce', 'ceny', 'nabywca', 'pozycje', 'zwolnienie', 'mpp', 'metodaKasowa', 'odwrotne', 'platnosc', 'uwagi', 'kor'];
const kopia = (x) => JSON.parse(JSON.stringify(x));

class Usluga {
  /** sejf: {szyfruj(tekst)->base64|null, odszyfruj(base64)->tekst}; null, gdy system nie ma bezpiecznego magazynu. */
  constructor({ magazyn, srodowisko, sejf, dzis = () => R.iso(new Date()), pobierz, odstep, api, para }) {
    Object.assign(this, { m: magazyn, sr: srodowisko, sejf, dzis, pobierz, odstep, para });
    this.konf = { ...SRODOWISKA[srodowisko], ...(api ? { api } : {}) };
    this.hasla = {}; this.zajete = new Set(); this.klient = null;
  }
  get d() { return this.m.d; }
  stan() {
    const d = kopia(this.d);
    for (const c of Object.values(d.certyfikaty)) { delete c.klucz; delete c.haslo; delete c.pem; }
    d.srodowisko = this.sr; d.dzis = this.dzis();
    d.faktury.forEach((f) => { f.kwoty = R.kwoty(f).razem; if (f.status === 'offline') f.doslacDo = R.nastepnyRoboczy(f.data); });
    return d;
  }
  daj(id) { const f = this.d.faktury.find((x) => x.id === id); if (!f) throw new Error('Nie ma takiego dokumentu.'); return f; }
  async zBlokada(id, fn) {
    if (this.zajete.has(id)) throw new Error('Ten dokument jest właśnie przetwarzany.');
    this.zajete.add(id); try { return await fn(); } finally { this.zajete.delete(id); }
  }

  // ── firma i klienci ──
  firma(x) {
    const stary = this.d.firma.nip;
    const f = { ...this.d.firma, ...x, nip: String(x.nip || '').replace(/\D/g, '') };
    for (const k of ['wzorFV', 'wzorKOR', 'wzorPRO']) if (!String(f[k]).includes('{nr}')) throw new Error('Wzór numeru musi zawierać {nr}.');
    if (f.nip && !R.nipOk(f.nip)) throw new Error('NIP firmy jest niepoprawny.');
    if (f.rachunek && !R.rachunekOk(f.rachunek)) throw new Error('Numer rachunku bankowego jest niepoprawny.');
    if (stary && stary !== f.nip && this.d.faktury.some((q) => q.status !== 'szkic')) throw new Error('Są już wystawione dokumenty na poprzedni NIP, więc nie można go zmienić.');
    this.d.firma = f; this.klient = null; this.m.zapisz();
  }
  klientZapisz(k) {
    if (!String(k.nazwa || '').trim()) throw new Error('Podaj nazwę klienta.');
    if (k.typ === 'nip' && !R.nipOk(k.nip)) throw new Error('NIP klienta jest niepoprawny.');
    const i = this.d.klienci.findIndex((x) => x.id === k.id);
    if (k.typ === 'nip' && this.d.klienci.some((x, j) => j !== i && x.typ === 'nip' && x.nip === k.nip)) throw new Error('Klient z tym NIP-em już jest na liście.');
    const n = { ...k, id: i >= 0 ? k.id : crypto.randomUUID() };
    if (i >= 0) this.d.klienci[i] = n; else this.d.klienci.push(n);
    this.m.zapisz(); return n.id;
  }
  klientUsun(id) { this.d.klienci = this.d.klienci.filter((x) => x.id !== id); this.m.zapisz(); }

  // ── produkty i usługi ──
  produktZapisz(p) {
    const n = { id: p.id, nazwa: String(p.nazwa || '').trim(), jm: String(p.jm || '').trim(), cena: String(p.cena == null ? '' : p.cena).trim(), stawka: p.stawka, ceny: p.ceny === 'brutto' ? 'brutto' : 'netto' };
    if (!n.nazwa) throw new Error('Podaj nazwę produktu lub usługi.');
    const c = R.dziesietna(n.cena, 4); if (c === null || c < 0n) throw new Error('Podaj poprawną cenę (do 4 miejsc po przecinku).');
    if (!R.STAWKI[n.stawka]) throw new Error('Wybierz stawkę VAT.');
    const l = this.d.produkty, i = l.findIndex((x) => x.id === n.id);
    if (l.some((x, k) => k !== i && x.nazwa.toLowerCase() === n.nazwa.toLowerCase())) throw new Error('Ta nazwa już jest na liście.');
    if (i >= 0) l[i] = n; else { n.id = crypto.randomUUID(); l.push(n); }
    this.m.zapisz(); return n.id;
  }
  produktUsun(id) { this.d.produkty = this.d.produkty.filter((x) => x.id !== id); this.m.zapisz(); }

  // ── raport miesiąca ──
  raport(mies) {
    if (!/^\d{4}-\d\d$/.test(mies || '')) throw new Error('Podaj miesiąc.');
    const sprz = this.d.faktury.filter((f) => f.rodzaj !== 'PRO' && ['przyjeta', 'offline', 'czeka'].includes(f.status) && f.data.startsWith(mies)).map((f) => ({ f, k: R.kwoty(f) }));
    const stawki = {}, suma = { netto: 0, vat: 0, brutto: 0 };
    for (const { k } of sprz) { for (const s of k.stawki) { const q = stawki[s.stawka] = stawki[s.stawka] || { stawka: s.stawka, netto: 0, vat: 0, brutto: 0 }; for (const x of ['netto', 'vat', 'brutto']) q[x] += s[x]; } for (const x of ['netto', 'vat', 'brutto']) suma[x] += k.razem[x]; }
    const koszty = this.d.koszty.filter((k) => k.data.startsWith(mies)), pln = koszty.filter((k) => k.waluta === 'PLN');
    return { mies, sprzedaz: { ile: sprz.length, ...suma }, stawki: R.KOLEJNOSC_KODOW.filter((k) => stawki[k]).map((k) => stawki[k]), koszty: { ile: koszty.length, inneWaluty: koszty.length - pln.length, netto: pln.reduce((s, k) => s + k.netto, 0), vat: pln.reduce((s, k) => s + k.vat, 0), brutto: pln.reduce((s, k) => s + k.brutto, 0) } };
  }
  /** Pliki dla księgowej: zestawienia CSV (średnik, przecinek, UTF-8 z BOM – otwiera je Excel) i XML-e z KSeF. */
  async pliki(mies) {
    this.raport(mies);
    const kw = (g) => R.zGroszy(g).replace('.', ','), pole = (t) => { let s = String(t == null ? '' : t); if (/^[=+@\t\r]|^-(?!\d)/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = (w) => '\ufeff' + w.map((l) => l.map(pole).join(';')).join('\r\n') + '\r\n', czysta = (t) => String(t).replace(/[^\p{L}\d.-]+/gu, '_').slice(0, 80);
    const out = [], uw = [];
    const s = this.d.faktury.filter((f) => f.rodzaj !== 'PRO' && ['przyjeta', 'offline', 'czeka'].includes(f.status) && f.data.startsWith(mies));
    out.push({ nazwa: `sprzedaz-${mies}.csv`, tresc: csv([['Numer', 'Rodzaj', 'Data wystawienia', 'Data sprzedaży', 'Nabywca', 'NIP', 'Stawka', 'Netto', 'VAT', 'Brutto', 'Numer KSeF'], ...s.flatMap((f) => R.kwoty(f).stawki.map((k) => [f.numer, f.rodzaj === 'KOR' ? 'korekta' : 'faktura', f.data, f.dataSprzedazy || '', f.nabywca.nazwa, f.nabywca.nip || f.nabywca.nr || '', R.STAWKI[k.stawka].opis, kw(k.netto), kw(k.vat), kw(k.brutto), f.ksef ? f.ksef.numer : 'jeszcze niewysłana']))]) });
    for (const f of s) { const x = this.m.dajPlik('xml', f.id); if (x) out.push({ nazwa: `xml/sprzedaz_${czysta(f.numer)}.xml`, tresc: x }); }
    const c = this.d.koszty.filter((k) => k.data.startsWith(mies));
    out.push({ nazwa: `koszty-${mies}.csv`, tresc: csv([['Numer', 'Data wystawienia', 'Sprzedawca', 'NIP', 'Netto', 'VAT', 'Brutto', 'Waluta', 'Zapłacono', 'Numer KSeF'], ...c.map((k) => [k.numer, k.data, k.sprzedawca.nazwa, k.sprzedawca.nip, kw(k.netto), kw(k.vat), kw(k.brutto), k.waluta, k.zaplacono || '', k.numerKsef])]) });
    for (const k of c) { try { out.push({ nazwa: `xml/koszt_${czysta(k.numerKsef)}.xml`, tresc: await this.kosztXml(k.id) }); } catch (e) { if (/^HASLO/.test(e.message)) throw e; uw.push(k.numer); } }
    return { pliki: out, brakXml: uw };
  }

  // ── szkice ──
  numer(rodzaj, poza) {
    const w = { VAT: 'wzorFV', KOR: 'wzorKOR', PRO: 'wzorPRO' }[rodzaj];
    return R.nastepnyNumer(this.d.firma[w], this.dzis(), this.d.faktury.filter((f) => f.id !== poza && f.status !== 'szkic').map((f) => f.numer));
  }
  nowa(rodzaj = 'VAT', zrodlo) {
    const f = this.d.firma, z = zrodlo ? kopia(this.daj(zrodlo)) : null;
    const b = { rodzaj, numer: this.numer(rodzaj), numerAuto: true, dataSprzedazy: this.dzis(), miejsce: f.miejsce, ceny: z ? z.ceny : 'netto', nabywca: z ? z.nabywca : { typ: 'nip' }, pozycje: z ? z.pozycje : [{ nazwa: '', jm: 'szt.', ilosc: '1', cena: '', stawka: f.vat ? '23' : 'zw' }],
      zwolnienie: z && z.zwolnienie ? z.zwolnienie : { typ: f.zwTyp, tekst: f.vat ? '' : f.zwTekst }, mpp: !!(z && z.mpp), metodaKasowa: !!(z && z.metodaKasowa), odwrotne: !!(z && z.odwrotne), uwagi: z ? z.uwagi : '',
      platnosc: { forma: z && z.platnosc.forma || '6', dni: z && z.platnosc.dni != null ? z.platnosc.dni : 14, rachunek: f.rachunek, bank: f.bank } };
    return b;
  }
  nowaKorekta(id) {
    const o = this.daj(id);
    if (o.rodzaj !== 'VAT' || o.status !== 'przyjeta') throw new Error('Korektę można wystawić dopiero do faktury przyjętej przez KSeF.');
    const kor = this.d.faktury.filter((f) => f.rodzaj === 'KOR' && f.kor.doId === id);
    const wToku = kor.find((f) => f.status !== 'przyjeta');
    if (wToku) throw new Error(`Najpierw dokończ albo usuń korektę ${wToku.numer}.`);
    const baza = kopia(kor.length ? kor[kor.length - 1] : o);
    return { ...this.nowa('KOR'), dataSprzedazy: o.dataSprzedazy, ceny: baza.ceny, nabywca: baza.nabywca, pozycje: baza.pozycje, zwolnienie: baza.zwolnienie, mpp: baza.mpp, metodaKasowa: baza.metodaKasowa, odwrotne: baza.odwrotne, uwagi: '',
      kor: { doId: id, przyczyna: '', typ: '', data: o.data, numer: o.numer, numerKsef: o.ksef.numer, przedPozycje: kopia(baza.pozycje), przedNabywca: kopia(baza.nabywca) } };
  }
  szkic(x) {
    const n = Object.fromEntries(POLA.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
    if (!['VAT', 'KOR', 'PRO'].includes(n.rodzaj)) throw new Error('Nieznany rodzaj dokumentu.');
    if (n.rodzaj === 'KOR') { // stan „przed” zawsze z bazy, nie z okna
      const wzor = n.id && this.d.faktury.some((f) => f.id === n.id) ? this.daj(n.id).kor : this.nowaKorekta(n.kor.doId).kor;
      n.kor = { ...wzor, przyczyna: n.kor.przyczyna, typ: n.kor.typ };
    }
    const i = n.id ? this.d.faktury.findIndex((f) => f.id === n.id) : -1;
    if (i >= 0 && !['szkic', 'odrzucona'].includes(this.d.faktury[i].status)) throw new Error('Wystawionego dokumentu nie można zmienić. Użyj korekty.');
    if (i >= 0 && this.d.faktury[i].offline) throw new Error('Faktury wydanej w trybie offline nie można zmienić.');
    const f = { ...n, id: i >= 0 ? n.id : crypto.randomUUID(), status: 'szkic', platnosci: [], zmieniono: new Date().toISOString() };
    if (i >= 0) this.d.faktury[i] = f; else this.d.faktury.push(f);
    this.m.zapisz(); return f.id;
  }
  usun(id) {
    const f = this.daj(id);
    if (f.offline || !(f.status === 'szkic' || f.status === 'odrzucona' || f.rodzaj === 'PRO')) throw new Error('Wystawionej faktury nie można usunąć. Skoryguj ją do zera.');
    this.d.faktury = this.d.faktury.filter((x) => x.id !== id); this.m.zapisz();
  }
  /** Wycofanie z kolejki: tylko gdy na pewno nic nie dotarło do KSeF. */
  cofnij(id) {
    const f = this.daj(id);
    if (f.status !== 'kolejka' || f.niepewna) throw new Error('Tego dokumentu nie można już cofnąć do edycji.');
    f.status = 'szkic'; this.m.zapisz();
  }

  // ── wystawianie ──
  async przygotuj(f, status) {
    const firma = this.d.firma, dzis = this.dzis();
    const n = { ...kopia(f), data: dzis, sprzedawca: { nip: firma.nip, nazwa: firma.nazwa, adres1: firma.adres1, adres2: firma.adres2, email: firma.email, telefon: firma.telefon, vat: firma.vat } };
    if (n.numerAuto) n.numer = this.numer(n.rodzaj, n.id);
    n.numer = String(n.numer || '').trim();
    if (n.numerAuto === false && this.d.faktury.some((x) => x.id !== n.id && x.status !== 'szkic' && x.rodzaj === n.rodzaj && x.numer === n.numer)) throw new Error('Ten numer jest już użyty.');
    if (!n.pozycje.some((p) => p.stawka === 'zw') && n.rodzaj !== 'KOR') delete n.zwolnienie;
    if (n.platnosc.dni != null && n.platnosc.dni !== '' && !n.platnosc.oplacona) n.platnosc.termin = R.dodajDni(dzis, Math.max(0, Math.min(3650, Math.trunc(+n.platnosc.dni) || 0)));
    else delete n.platnosc.termin;
    if (n.platnosc.oplacona) n.platnosc.dataZaplaty = dzis;
    const b = R.sprawdz(n, firma);
    if (b.length) throw new Error(b.join('\n'));
    if (n.rodzaj === 'KOR') delete n.platnosc.termin;
    if (n.platnosc.oplacona) n.platnosci = [{ data: dzis, kwota: R.kwoty(n).razem.brutto }];
    if (n.rodzaj !== 'PRO') {
      const xml = F.zbuduj(n, new Date().toISOString().replace(/\.\d+Z$/, 'Z'));
      const bl = await F.waliduj(xml);
      if (bl.length) throw new Error('Dokument nie przechodzi schematu FA(3):\n' + bl.slice(0, 3).join('\n'));
      this.m.zapiszPlik('xml', n.id, xml);
      n.skrot = P.skrot(xml);
    }
    n.status = status; n.srodowisko = this.sr; delete n.powod; delete n.ref;
    Object.keys(f).forEach((k) => delete f[k]); Object.assign(f, n);
    this.m.zapisz();
  }
  async wystaw(id, tryb) {
    return this.zBlokada(id, async () => {
      const f = this.daj(id);
      if (f.rodzaj === 'PRO') { if (f.status !== 'szkic') throw new Error('Ta proforma jest już wystawiona.'); await this.przygotuj(f, 'wystawiona'); return { stan: 'wystawiona' }; }
      if (!this.konf.czynne) throw new Error('Wysyłka prawdziwych faktur jest w tej wersji wyłączona.');
      if (!['szkic', 'kolejka'].includes(f.status)) throw new Error('Ten dokument jest już wystawiony.');
      const paraLog = this.certyfikat('logowanie');
      if (tryb === 'offline') {
        if (f.niepewna) throw new Error('Nie wiadomo, czy KSeF nie dostał już tej faktury. Najpierw spróbuj wysłać ponownie.');
        const paraOff = this.certyfikat('offline');
        await this.przygotuj(f, 'offline');
        f.offline = true; f.linkCert = P.linkCertyfikatu(this.konf.qr, f.sprzedawca.nip, f.skrot, paraOff);
        this.m.zapisz();
        return { stan: 'offline', doslacDo: R.nastepnyRoboczy(f.data) };
      }
      if (f.status === 'szkic' || (!f.niepewna && f.data !== this.dzis())) await this.przygotuj(f, 'kolejka');
      return this.wyslij(f, paraLog);
    });
  }
  async wyslij(f, para) {
    const k = this.polacz(para), xml = this.m.dajPlik('xml', f.id);
    if (!xml || P.skrot(xml) !== f.skrot) throw new Error('Zapisany plik faktury został zmieniony albo zniknął. Nie wysyłam go.');
    let w;
    try {
      w = await k.wyslij(xml, { offline: !!f.offline, zapisz: (ref) => { f.ref = ref; f.status = 'czeka'; delete f.niepewna; this.m.zapisz(); } });
    } catch (e) {
      if (e.niepewny) { f.niepewna = true; this.m.zapisz(); }
      if (f.status === 'czeka') return { stan: 'czeka', powod: e.message };
      throw e;
    }
    return this.przyjmij(f, w);
  }
  przyjmij(f, w) {
    if (w.stan === 'przyjeta') {
      f.status = 'przyjeta'; f.ksef = { numer: w.numerKsef, przyjeto: w.przyjeto }; delete f.powod; delete f.niepewna;
      if (w.upo) { this.m.zapiszPlik('upo', f.id, w.upo); f.ksef.upo = true; }
    } else if (w.stan === 'odrzucona') { f.status = 'odrzucona'; f.powod = w.powod; delete f.niepewna; } else f.status = 'czeka';
    this.m.zapisz(); return { stan: f.status, powod: w.powod, numer: f.ksef && f.ksef.numer };
  }
  async doslij(id) {
    return this.zBlokada(id, async () => {
      const f = this.daj(id);
      if (f.status === 'czeka') return this.przyjmij(f, await this.polacz(this.certyfikat('logowanie')).wynik(f.ref, this.m.dajPlik('xml', id)));
      if (f.status !== 'offline') throw new Error('Ten dokument nie czeka na wysłanie.');
      return this.wyslij(f, this.certyfikat('logowanie'));
    });
  }

  // ── certyfikaty ──
  certyfikatWczytaj(rodzaj, cert, klucz, haslo) {
    const p = P.wczytaj(cert, klucz, haslo), o = P.opis(p.cert);
    if (Date.parse(o.wazny) < Date.now()) throw new Error('Ten certyfikat stracił już ważność.');
    if (rodzaj === 'offline' && /uwierzytelni/i.test(o.nazwa)) throw new Error('To certyfikat do uwierzytelniania. Tutaj potrzebny jest certyfikat typu offline.');
    if (rodzaj === 'logowanie' && /offline/i.test(o.nazwa)) throw new Error('To certyfikat offline. Tutaj potrzebny jest certyfikat do uwierzytelniania.');
    // Klucz zawsze leży na dysku zaszyfrowany; hasło do niego trzyma systemowy magazyn albo tylko pamięć programu.
    const tajne = haslo || (this.sejf ? crypto.randomBytes(24).toString('base64') : null);
    if (!tajne) throw new Error('Ten klucz nie ma hasła, a system nie udostępnia bezpiecznego magazynu. Zabezpiecz klucz hasłem i spróbuj ponownie.');
    this.d.certyfikaty[rodzaj] = { ...o, pem: p.cert.toString(), klucz: p.klucz.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: tajne }), haslo: this.sejf ? this.sejf.szyfruj(tajne) : null };
    this.hasla[rodzaj] = tajne; this.klient = null; this.m.zapisz();
  }
  certyfikatTestowy() {
    if (this.sr !== 'test') throw new Error('Certyfikat testowy działa tylko w środowisku testowym.');
    const f = this.d.firma; if (!R.nipOk(f.nip)) throw new Error('Najpierw zapisz NIP i nazwę firmy.');
    const c = P.certyfikatTestowy(f.nip, f.nazwa || 'Firma testowa'), h = crypto.randomBytes(24).toString('base64');
    const enc = crypto.createPrivateKey(c.klucz).export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: h });
    for (const r of ['logowanie', 'offline']) { this.certyfikatWczytaj(r, c.cert, enc, h); this.d.certyfikaty[r].testowy = true; }
    this.m.zapisz();
  }
  podajHaslo(rodzaj, haslo) { const c = this.d.certyfikaty[rodzaj]; if (!c) throw new Error('Brak certyfikatu.'); P.wczytaj(c.pem, c.klucz, haslo); this.hasla[rodzaj] = haslo; }
  certyfikat(rodzaj) {
    const c = this.d.certyfikaty[rodzaj];
    if (!c) throw new Error(rodzaj === 'offline' ? 'Do trybu offline potrzebny jest certyfikat KSeF typu offline. Dodaj go w Ustawieniach.' : 'Najpierw dodaj certyfikat KSeF w Ustawieniach.');
    if (Date.parse(c.wazny) < Date.now()) throw new Error('Certyfikat KSeF stracił ważność. Dodaj nowy w Ustawieniach.');
    let h = this.hasla[rodzaj];
    if (!h && c.haslo && this.sejf) { try { h = this.sejf.odszyfruj(c.haslo); } catch { /* inny użytkownik lub komputer */ } }
    if (!h) throw new Error('HASLO:' + rodzaj);
    this.hasla[rodzaj] = h;
    return P.wczytaj(c.pem, c.klucz, h);
  }
  polacz(para) {
    if (!R.nipOk(this.d.firma.nip)) throw new Error('Uzupełnij NIP firmy w Ustawieniach.');
    if (!this.klient) this.klient = new Ksef({ api: this.konf.api, nip: this.d.firma.nip, para, pobierz: this.pobierz, odstep: this.odstep });
    return this.klient;
  }
  async sprawdzPolaczenie() { const p = this.certyfikat('logowanie'); this.klient = null; await this.polacz(p).token(); return 'Połączenie z KSeF działa.'; }

  // ── koszty ──
  async pobierzKoszty() {
    return this.zBlokada('koszty', async () => {
      const w = await this.polacz(this.certyfikat('logowanie')).koszty(this.d.kosztyOd || '2026-02-01T00:00:00Z');
      const g = (x) => Math.round(Number(x) * 100); let nowe = 0;
      for (const f of w.faktury) {
        if (this.d.koszty.some((k) => k.numerKsef === f.ksefNumber)) continue;
        this.d.koszty.push({ id: crypto.createHash('sha256').update(f.ksefNumber).digest('hex').slice(0, 24), numerKsef: f.ksefNumber, numer: f.invoiceNumber, data: f.issueDate, sprzedawca: { nip: f.seller.nip, nazwa: f.seller.name || f.seller.nip }, netto: g(f.netAmount), vat: g(f.vatAmount), brutto: g(f.grossAmount), waluta: f.currency, rodzaj: f.invoiceType, zaplacono: null }); nowe++;
      }
      if (w.hwm) this.d.kosztyOd = w.hwm;
      this.m.zapisz(); return nowe;
    });
  }
  koszt(id) { const k = this.d.koszty.find((x) => x.id === id); if (!k) throw new Error('Nie ma takiej faktury kosztowej.'); return k; }
  async kosztXml(id) {
    const k = this.koszt(id); let x = this.m.dajPlik('xml', 'koszt-' + id);
    if (!x) { x = await this.polacz(this.certyfikat('logowanie')).faktura(k.numerKsef); this.m.zapiszPlik('xml', 'koszt-' + id, x); }
    return x;
  }
  kosztZaplacony(id, data) { this.koszt(id).zaplacono = data || null; this.m.zapisz(); }

  // ── płatności ──
  wplata(id, kwota, data) {
    const f = this.daj(id), g = R.grosze(kwota);
    if (f.rodzaj !== 'VAT' || f.status === 'szkic' || f.status === 'odrzucona') throw new Error('Wpłatę można dodać tylko do wystawionej faktury.');
    if (!g) throw new Error('Podaj poprawną kwotę wpłaty.');
    if (!/^\d{4}-\d\d-\d\d$/.test(data || '')) throw new Error('Podaj datę wpłaty.');
    f.platnosci.push({ data, kwota: g }); this.m.zapisz();
  }
  wplataUsun(id, nr) { this.daj(id).platnosci.splice(nr, 1); this.m.zapisz(); }

  // ── podgląd i pliki ──
  async html(id) {
    const f = kopia(this.daj(id)), firma = this.d.firma;
    if (!f.sprzedawca) f.sprzedawca = firma;
    if (!f.data) f.data = this.dzis();
    const kody = [];
    if (f.skrot && f.status !== 'szkic' && f.status !== 'kolejka' && f.status !== 'odrzucona') {
      kody.push({ link: P.linkFaktury(this.konf.qr, f.sprzedawca.nip, f.data, f.skrot), opis: f.ksef ? f.ksef.numer : 'OFFLINE' });
      if (f.offline && !f.ksef) kody.push({ link: f.linkCert, opis: 'CERTYFIKAT' });
    }
    return fakturaHtml(f, { kody, test: this.sr === 'test', szkic: ['szkic', 'kolejka', 'odrzucona'].includes(f.status) && f.rodzaj !== 'PRO' || (f.rodzaj === 'PRO' && f.status === 'szkic') });
  }
  /** Podgląd przed wystawieniem: ten sam wygląd, bez zapisywania czegokolwiek. */
  async podgladSzkicu(x) {
    const f = kopia(Object.fromEntries(POLA.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]))), firma = this.d.firma;
    f.sprzedawca = firma; f.data = this.dzis(); f.platnosc = f.platnosc || {}; f.pozycje = f.pozycje || [];
    if (!f.pozycje.concat(f.kor ? f.kor.przedPozycje : []).some((p) => p.stawka === 'zw')) delete f.zwolnienie;
    if (f.platnosc.dni !== '' && f.platnosc.dni != null && f.rodzaj !== 'KOR') f.platnosc.termin = R.dodajDni(f.data, Math.max(0, Math.min(3650, Math.trunc(+f.platnosc.dni) || 0)));
    f.pozycje.forEach((p) => { if (R.dziesietna(p.ilosc, 6) === null) p.ilosc = '0'; if (R.dziesietna(p.cena, 4) === null) p.cena = '0'; });
    return fakturaHtml(f, { test: this.sr === 'test', szkic: true });
  }
  async kosztHtml(id) {
    const k = this.koszt(id), xml = await this.kosztXml(id);
    return fakturaHtml(zXml(xml), { kody: [{ link: P.linkFaktury(this.konf.qr, k.sprzedawca.nip, k.data, P.skrot(xml)), opis: k.numerKsef }], test: this.sr === 'test' });
  }
  /** Dane firmy po NIP z wykazu podatników VAT (Ministerstwo Finansów). Wysyłany jest tylko NIP. */
  async poNip(nip) {
    nip = String(nip || '').replace(/\D/g, '');
    if (!R.nipOk(nip)) throw new Error('NIP jest niepoprawny.');
    let o;
    try { o = await (this.pobierz || fetch)(`https://wykazpodatnikowvat.mf.gov.pl/api/search/nip/${nip}?date=${this.dzis()}`, { signal: AbortSignal.timeout(15000) }); } catch (e) { throw Object.assign(new Error('Brak połączenia z wykazem podatników VAT.'), { powod: String((e.cause && (e.cause.code || e.cause.message)) || e.message) }); }
    const j = await o.json().catch(() => ({})), s = j.result && j.result.subject;
    if (o.status === 429) throw new Error('Dzienny limit zapytań do wykazu został wyczerpany. Wpisz dane ręcznie.');
    if (!s) throw new Error('Nie ma tego NIP-u w wykazie podatników VAT. Wpisz dane ręcznie.');
    const adr = s.workingAddress || s.residenceAddress || '', i = adr.lastIndexOf(', ');
    return { nip, nazwa: s.name, adres1: i > 0 ? adr.slice(0, i) : adr, adres2: i > 0 ? adr.slice(i + 2) : '', statusVat: s.statusVat };
  }
}
module.exports = { Usluga };
