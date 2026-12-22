const test = require('node:test'), a = require('node:assert/strict');
const R = require('../lib/rachunek'), F = require('../lib/fa3'), { faktura, firma } = require('./dane');
const T = '2026-12-21T10:00:00Z';
const dobra = async (f) => { const x = F.zbuduj(f, T); const b = await F.waliduj(x); a.deepEqual(b, [], x); return x; };
test('kwoty i zaokrąglenia', () => {
  const k = R.policz(faktura().pozycje, 'netto');
  a.deepEqual(k.wiersze, [19999, 3100]);
  a.deepEqual(k.razem, { netto: 23099, vat: 4600 + 155, brutto: 23099 + 4755 });
  a.deepEqual(R.policz([{ ilosc: '1', cena: '123', stawka: '23' }], 'brutto').razem, { netto: 10000, vat: 2300, brutto: 12300 });
  a.equal(R.wartosc({ ilosc: '1', cena: '0.005' }), 1); a.equal(R.wartosc({ ilosc: '0.1', cena: '0.3' }), 3);
  a.equal(R.dziesietna('1 234,50', 2), 123450n); a.equal(R.dziesietna('1.234', 2), null); a.equal(R.dziesietna('abc', 2), null);
  a.equal(R.ladnie(-123456789), '-1\u00a0234\u00a0567,89'); a.equal(R.liczbaXml('0,50', 4), '0.5');
});
test('dni robocze, numery, NIP, rachunek', () => {
  a.equal(R.nastepnyRoboczy('2026-12-23'), '2026-12-28'); a.equal(R.nastepnyRoboczy('2026-12-31'), '2027-01-04');
  a.equal(R.nastepnyRoboczy('2027-03-26'), '2027-03-30'); a.equal(R.nastepnyRoboczy('2027-05-26'), '2027-05-28');
  a.equal(R.nastepnyNumer('FV/{nr}/{MM}/{RRRR}', '2026-12-01', ['FV/2/12/2026', 'FV/10/12/2026', 'FV/99/11/2026']), 'FV/11/12/2026');
  a.ok(R.nipOk('5265877635')); a.ok(!R.nipOk('5265877634')); a.ok(R.rachunekOk('61 1090 1014 0000 0712 1981 2874')); a.ok(!R.rachunekOk('62109010140000071219812874'));
});
test('XML przechodzi oficjalny schemat FA(3)', async () => {
  a.deepEqual(R.sprawdz(faktura(), firma), []);
  const x = await dobra(faktura()); a.match(x, /<P_13_1>199\.99<\/P_13_1><P_14_1>46\.00<\/P_14_1><P_13_3>31\.00<\/P_13_3><P_14_3>1\.55<\/P_14_3><P_15>278\.54<\/P_15>/);
  await dobra(faktura({ ceny: 'brutto', metodaKasowa: true, mpp: true, platnosc: { forma: '1', oplacona: true } }));
  const kazda = R.KOLEJNOSC_KODOW.map((s) => ({ nazwa: 'P ' + s, jm: 'h', ilosc: '1.5', cena: '100', stawka: s, gtu: 'GTU_12' }));
  await dobra(faktura({ pozycje: kazda, odwrotne: true, zwolnienie: { typ: 'A', tekst: 'art. 43 ust. 1 pkt 19' }, nabywca: { typ: 'ue', kraj: 'DE', nr: '123456789', nazwa: 'GmbH', adres1: 'Str. 1' } }));
  for (const typ of ['A', 'B', 'C']) await dobra(faktura({ sprzedawca: { ...firma, vat: false }, pozycje: [{ nazwa: 'Usługa', ilosc: '1', cena: '50', stawka: 'zw' }], zwolnienie: { typ, tekst: 'art. 113 ust. 1 i 9' }, nabywca: { typ: 'brak', nazwa: 'Jan Nowak' }, platnosc: {} }));
  await dobra(faktura({ nabywca: { typ: 'inny', kraj: 'US', nr: '99-1', nazwa: 'Inc', adres1: 'Main 1' }, uwagi: 'zły\u0001\u0080 znak ' + 'x'.repeat(500) }));
});
test('schemat faktycznie odrzuca błędny plik', async () => { a.ok((await F.waliduj(F.zbuduj(faktura(), T).replace('<P_12>23<', '<P_12>24<'))).length); });
test('korekty', async () => {
  const f = faktura(), kor = (x, y = {}) => ({ ...faktura(), rodzaj: 'KOR', numer: 'KOR/1/12/2026', kor: { przyczyna: 'Zwrot', typ: '2', data: f.data, numer: f.numer, numerKsef: '5265877635-20261221-0100001AF629-AF', przedPozycje: f.pozycje, przedNabywca: f.nabywca }, ...x, ...y });
  const zero = kor({ pozycje: f.pozycje.map((p) => ({ ...p, ilosc: '0' })) });
  a.deepEqual(R.sprawdz(zero), []); a.deepEqual(R.kwoty(zero).razem, { netto: -23099, vat: -4755, brutto: -27854 });
  let x = await dobra(zero); a.equal(x.match(/StanPrzed>1/g).length, 2); a.match(x, /<P_15>-278\.54</);
  x = await dobra(kor({ pozycje: [f.pozycje[0], { ...f.pozycje[1], ilosc: '1' }, { nazwa: 'Dodana', ilosc: '1', cena: '5', stawka: '8' }] })); a.ok(!x.includes('Naprawa'));
  x = await dobra(kor({ nabywca: { ...f.nabywca, nazwa: 'Klient poprawiony' } })); a.match(x, /<Podmiot2K>/); a.ok(!x.includes('<FaWiersz>')); a.match(x, /<P_15>0\.00</);
  a.match(R.sprawdz(kor({})).join(), /niczego nie zmienia/); a.match(R.sprawdz(kor({ nabywca: { ...f.nabywca, nip: '5265877635' } })).join(), /do zera/);
});
test('blokady formularza', () => {
  a.match(R.sprawdz(faktura({ sprzedawca: { ...firma, vat: false } })).join(), /zwolniona z VAT/);
  a.match(R.sprawdz(faktura({ pozycje: [] })).join(), /co najmniej jedną/);
  a.match(R.sprawdz(faktura({ pozycje: [{ nazwa: 'x', ilosc: '1', cena: '1', stawka: 'zw' }] })).join(), /podstawę prawną/);
});
