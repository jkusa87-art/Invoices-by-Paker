'use strict';
/* Faktura -> XML zgodny ze strukturą FA(3) i sprawdzenie oficjalnym schematem XSD. */
const fs = require('fs');
const path = require('path');
const R = require('./rachunek');

const NS = 'http://crd.gov.pl/wzor/2025/06/25/13775/';
// Znaki, które KSeF odrzuca, oraz znaki sterujące.
// eslint-disable-next-line no-control-regex
const ZLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u0084\u0086-\u009f\ufdd0-\ufdef\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const czysty = (t) => String(t == null ? '' : t).replace(ZLE, '').replace(/\s+/g, ' ').trim();
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const el = (n, t, max = 256) => { const c = [...czysty(t)].slice(0, max).join('').trim(); return c ? `<${n}>${esc(c)}</${n}>` : ''; };
const kw = (n, g) => `<${n}>${R.zGroszy(g)}</${n}>`;

function adres(tag, kraj, a1, a2) {
  return a1 ? `<${tag}><KodKraju>${esc(kraj || 'PL')}</KodKraju>${el('AdresL1', a1, 512)}${el('AdresL2', a2, 512)}</${tag}>` : '';
}
function idNabywcy(n) {
  const id = n.typ === 'nip' ? `<NIP>${n.nip}</NIP>`
    : n.typ === 'ue' ? `<KodUE>${n.kraj}</KodUE>${el('NrVatUE', n.nr, 12)}`
      : n.typ === 'inny' ? `${n.kraj ? `<KodKraju>${esc(n.kraj)}</KodKraju>` : ''}${el('NrID', n.nr, 50)}`
        : '<BrakID>1</BrakID>';
  return `<DaneIdentyfikacyjne>${id}${el('Nazwa', n.nazwa, 512)}</DaneIdentyfikacyjne>`;
}
const krajNabywcy = (n) => (n.typ === 'nip' || n.typ === 'brak' ? 'PL' : n.kraj === 'EL' ? 'GR' : n.kraj || 'PL');

function wiersz(p, nr, ceny, przed) {
  const b = ceny === 'brutto', w = R.wartosc(p);
  return '<FaWiersz>'
    + `<NrWierszaFa>${nr}</NrWierszaFa>`
    + el('P_7', p.nazwa, 512) + el('PKWiU', p.pkwiu, 50) + el('P_8A', p.jm) + `<P_8B>${R.liczbaXml(p.ilosc, 6)}</P_8B>`
    + (b ? `<P_9B>${R.liczbaXml(p.cena, 4)}</P_9B>${kw('P_11A', w)}` : `<P_9A>${R.liczbaXml(p.cena, 4)}</P_9A>${kw('P_11', w)}`)
    + `<P_12>${p.stawka}</P_12>` + (p.gtu ? `<GTU>${p.gtu}</GTU>` : '') + (przed ? '<StanPrzed>1</StanPrzed>' : '')
    + '</FaWiersz>';
}

/** Buduje XML. Data wytworzenia przychodzi z zewnątrz, żeby ten sam dokument dawał zawsze te same bajty. */
function zbuduj(f, wytworzono) {
  if (f.rodzaj === 'PRO') throw new Error('Proformy nie wysyła się do KSeF.');
  const s = f.sprzedawca, n = f.nabywca, k = R.kwoty(f), kor = f.rodzaj === 'KOR';
  const wszystkie = f.pozycje.concat(kor ? f.kor.przedPozycje : []);
  const maZw = wszystkie.some((p) => p.stawka === 'zw');
  const prefiks = wszystkie.some((p) => p.stawka === '0 WDT' || p.stawka === 'np II');
  let x = '<?xml version="1.0" encoding="UTF-8"?>\n' + `<Faktura xmlns="${NS}">`;
  x += '<Naglowek><KodFormularza kodSystemowy="FA (3)" wersjaSchemy="1-0E">FA</KodFormularza><WariantFormularza>3</WariantFormularza>'
    + `<DataWytworzeniaFa>${wytworzono}</DataWytworzeniaFa><SystemInfo>Faktury by Paker</SystemInfo></Naglowek>`;
  x += '<Podmiot1>' + (prefiks ? '<PrefiksPodatnika>PL</PrefiksPodatnika>' : '')
    + `<DaneIdentyfikacyjne><NIP>${s.nip}</NIP>${el('Nazwa', s.nazwa, 512)}</DaneIdentyfikacyjne>` + adres('Adres', 'PL', s.adres1, s.adres2)
    + (s.email || s.telefon ? `<DaneKontaktowe>${el('Email', s.email, 255)}${el('Telefon', s.telefon, 16)}</DaneKontaktowe>` : '') + '</Podmiot1>';
  x += `<Podmiot2>${idNabywcy(n)}${adres('Adres', krajNabywcy(n), n.adres1, n.adres2)}`
    + (n.email || n.telefon ? `<DaneKontaktowe>${el('Email', n.email, 255)}${el('Telefon', n.telefon, 16)}</DaneKontaktowe>` : '')
    + '<JST>2</JST><GV>2</GV></Podmiot2>';
  x += `<Fa><KodWaluty>PLN</KodWaluty><P_1>${f.data}</P_1>${el('P_1M', f.miejsce)}${el('P_2', f.numer)}`;
  if (f.dataSprzedazy) x += `<P_6>${f.dataSprzedazy}</P_6>`;
  for (const st of k.stawki) {
    const d = R.STAWKI[st.stawka];
    x += kw(d.n, st.netto) + (d.v ? kw(d.v, st.vat) : '');
  }
  x += kw('P_15', k.razem.brutto);
  const t = (w) => (w ? 1 : 2);
  const zw = f.zwolnienie || {};
  x += `<Adnotacje><P_16>${t(f.metodaKasowa)}</P_16><P_17>2</P_17><P_18>${t(f.odwrotne)}</P_18><P_18A>${t(f.mpp)}</P_18A>`
    + '<Zwolnienie>' + (maZw ? `<P_19>1</P_19>${el('P_19' + (['A', 'B', 'C'].includes(zw.typ) ? zw.typ : 'A'), zw.tekst)}` : '<P_19N>1</P_19N>') + '</Zwolnienie>'
    + '<NoweSrodkiTransportu><P_22N>1</P_22N></NoweSrodkiTransportu><P_23>2</P_23><PMarzy><P_PMarzyN>1</P_PMarzyN></PMarzy></Adnotacje>';
  x += `<RodzajFaktury>${kor ? 'KOR' : 'VAT'}</RodzajFaktury>`;
  if (kor) {
    const o = f.kor;
    x += el('PrzyczynaKorekty', o.przyczyna) + (['1', '2', '3'].includes(o.typ) ? `<TypKorekty>${o.typ}</TypKorekty>` : '')
      + `<DaneFaKorygowanej><DataWystFaKorygowanej>${o.data}</DataWystFaKorygowanej>${el('NrFaKorygowanej', o.numer)}`
      + (o.numerKsef ? `<NrKSeF>1</NrKSeF><NrKSeFFaKorygowanej>${o.numerKsef}</NrKSeFFaKorygowanej>` : '<NrKSeFN>1</NrKSeFN>') + '</DaneFaKorygowanej>';
    if (R.kluczNabywcy(o.przedNabywca) !== R.kluczNabywcy(n)) x += `<Podmiot2K>${idNabywcy(o.przedNabywca)}${adres('Adres', krajNabywcy(o.przedNabywca), o.przedNabywca.adres1, o.przedNabywca.adres2)}</Podmiot2K>`;
  }
  if (f.uwagi && czysty(f.uwagi)) x += `<DodatkowyOpis><Klucz>Uwagi</Klucz>${el('Wartosc', f.uwagi)}</DodatkowyOpis>`;
  if (kor) {
    const ile = Math.max(f.pozycje.length, f.kor.przedPozycje.length);
    for (let i = 0; i < ile; i++) {
      const a = f.kor.przedPozycje[i], b = f.pozycje[i];
      if (a && b && R.kluczPozycji(a) === R.kluczPozycji(b)) continue;
      if (a) x += wiersz(a, i + 1, f.ceny, true);
      x += wiersz(b || { ...a, ilosc: '0' }, i + 1, f.ceny, false);
    }
  } else f.pozycje.forEach((p, i) => { x += wiersz(p, i + 1, f.ceny, false); });
  const pl = f.platnosc || {};
  if (pl.oplacona || pl.termin || pl.forma) {
    x += '<Platnosc>' + (pl.oplacona ? `<Zaplacono>1</Zaplacono><DataZaplaty>${pl.dataZaplaty || f.data}</DataZaplaty>` : '')
      + (!pl.oplacona && pl.termin ? `<TerminPlatnosci><Termin>${pl.termin}</Termin></TerminPlatnosci>` : '')
      + (pl.forma ? `<FormaPlatnosci>${pl.forma}</FormaPlatnosci>` : '')
      + (pl.rachunek ? `<RachunekBankowy><NrRB>${pl.rachunek.replace(/[\s-]/g, '').replace(/^PL/i, '')}</NrRB>${el('NazwaBanku', pl.bank)}</RachunekBankowy>` : '') + '</Platnosc>';
  }
  return x + '</Fa></Faktura>';
}

let schematy;
async function waliduj(xml) {
  const { validateXML } = await import('xmllint-wasm');
  const dir = path.join(__dirname, '..', 'schemy');
  schematy = schematy || Object.fromEntries(['FA3', 'StrukturyDanych_v10-0E', 'ElementarneTypyDanych_v10-0E', 'KodyKrajow_v10-0E'].map((n) => [n, { fileName: n + '.xsd', contents: fs.readFileSync(path.join(dir, n + '.xsd'), 'utf8') }]));
  const { FA3, ...reszta } = schematy;
  const w = await validateXML({ xml: { fileName: 'faktura.xml', contents: xml }, schema: [FA3], preload: Object.values(reszta) });
  return w.valid ? [] : w.errors.map((e) => String(e.message || e.rawMessage).replace(/\{http[^}]*\}/g, ''));
}

module.exports = { zbuduj, waliduj, NS };
