const test = require('node:test'), a = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { Magazyn } = require('../lib/magazyn'), { Usluga } = require('../lib/usluga'), { zXml } = require('../lib/druk'), P = require('../lib/podpis'), { serwer } = require('./zamiennik'), { firma, faktura } = require('./dane');
const sejf = { szyfruj: (t) => Buffer.from('S' + t).toString('base64'), odszyfruj: (b) => Buffer.from(b, 'base64').toString().slice(1) };
test('cała droga dokumentu', async () => {
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-')), s = await serwer(); let dzis = '2026-12-21';
  const nowa = (x = {}) => new Usluga({ magazyn: new Magazyn(kat), srodowisko: 'test', sejf, dzis: () => dzis, api: s.url, odstep: 5, ...x });
  try {
    let u = nowa(); u.firma({ ...u.d.firma, ...firma, rachunek: '' });
    const f0 = () => ({ ...u.nowa(), nabywca: faktura().nabywca, pozycje: faktura().pozycje });
    const id = u.szkic(f0()); await a.rejects(u.wystaw(id), /dodaj certyfikat/);
    u.certyfikatTestowy(); a.ok(!JSON.stringify(u.stan()).includes('PRIVATE')); a.ok(!/BEGIN PRIVATE/.test(fs.readFileSync(path.join(kat, 'dane.json'), 'utf8')));
    u = nowa(); // po ponownym uruchomieniu hasło wraca z sejfu
    a.match(await u.sprawdzPolaczenie(), /działa/);
    a.equal((await u.wystaw(id)).stan, 'przyjeta'); let f = u.daj(id); a.equal(f.numer, 'FV/1/12/2026'); a.equal(f.platnosc.termin, '2027-01-04'); a.ok(f.ksef.upo);
    await a.rejects(u.wystaw(id), /już wystawiony/); a.throws(() => u.szkic(f), /nie można zmienić/); a.throws(() => u.usun(id), /do zera/); a.throws(() => u.firma({ ...u.d.firma, nip: '1111111111' }), /nie można go zmienić/);
    let h = await u.html(id); a.match(h, new RegExp(f.ksef.numer)); a.equal(h.match(/<figure/g).length, 1); a.match(h, /DOKUMENT TESTOWY/); a.ok(!h.includes('<Sp.'));
    // korekta, potem korekta korekty
    let k = u.nowaKorekta(id); k.kor.przyczyna = 'Zwrot'; k.kor.przedPozycje = []; k.pozycje[1].ilosc = '1'; const kid = u.szkic(k);
    a.equal(u.daj(kid).kor.przedPozycje.length, 2); a.throws(() => u.nowaKorekta(id), /dokończ/);
    a.equal((await u.wystaw(kid)).stan, 'przyjeta'); k = u.nowaKorekta(id); a.equal(k.kor.przedPozycje[1].ilosc, '1'); a.match(await u.html(kid), /Do zwrotu/);
    // offline
    const o = u.szkic(f0()); const w = await u.wystaw(o, 'offline'); a.equal(w.doslacDo, '2026-12-22'); h = await u.html(o); a.equal(h.match(/<figure/g).length, 2); a.match(h, /CERTYFIKAT/);
    a.throws(() => u.usun(o)); const przed = u.m.dajPlik('xml', o); dzis = '2026-12-22'; a.equal((await u.doslij(o)).stan, 'przyjeta'); a.equal(u.m.dajPlik('xml', o), przed); a.equal(s.przyjete.at(-1).offline, true); a.equal(s.przyjete.at(-1).xml, przed);
    // zerwane połączenie: ta sama faktura, bez dubla
    const z = u.szkic(f0()); s.urwij = true; await a.rejects(u.wystaw(z), /Brak połączenia/); a.ok(u.daj(z).niepewna, 'niepewna'); s.urwij = false;
    a.throws(() => u.cofnij(z)); await a.rejects(u.wystaw(z, 'offline'), /Nie wiadomo/); dzis = '2026-12-23'; const ile = s.przyjete.length; a.equal((await u.wystaw(z)).stan, 'przyjeta'); a.equal(s.przyjete.length, ile); a.equal(u.daj(z).data, '2026-12-22');
    // brak internetu przed wysłaniem: można cofnąć, a numer i data odświeżą się
    const b = nowa({ api: 'http://127.0.0.1:1' }); const q = b.szkic({ ...b.nowa(), nabywca: faktura().nabywca, pozycje: faktura().pozycje }); await a.rejects(b.wystaw(q), /Brak połączenia/); a.equal(b.daj(q).status, 'kolejka'); b.cofnij(q); a.equal(b.daj(q).status, 'szkic');
    u = nowa(); dzis = '2027-01-02'; a.equal((await u.wystaw(q)).stan, 'przyjeta'); a.equal(u.daj(q).numer, 'FV/1/01/2027');
    // proforma, wpłaty, koszty
    const p = u.szkic({ ...u.nowa('PRO'), nabywca: faktura().nabywca, pozycje: faktura().pozycje }); a.equal((await u.wystaw(p)).stan, 'wystawiona'); a.equal(u.nowa('VAT', p).pozycje.length, 2);
    u.wplata(id, '100,50', '2027-01-02'); a.equal(u.daj(id).platnosci[0].kwota, 10050); a.throws(() => u.wplata(id, 'x', '2027-01-02'), /kwotę/);
    a.equal(await u.pobierzKoszty(), 3); a.equal(await u.pobierzKoszty(), 0); const c = u.d.koszty[1]; h = await u.kosztHtml(c.id); a.match(h, /Hurtownia Części 2/); a.match(h, /516,60/);
    const x = zXml(u.m.dajPlik('xml', id)); a.equal(x.nabywca.nazwa, 'Klient <Sp. z o.o.>'); a.equal(x.kwotyXml.razem.brutto, 27854);
    // produkty, raport, pliki dla księgowej, podgląd
    const pid = u.produktZapisz({ nazwa: 'Diagnoza', jm: 'szt.', cena: '99,90', stawka: '23' }); a.throws(() => u.produktZapisz({ nazwa: 'diagnoza', cena: '1', stawka: '23' }), /już jest/); a.throws(() => u.produktZapisz({ nazwa: 'x', cena: 'y', stawka: '23' }), /cenę/); u.produktUsun(pid); a.equal(u.d.produkty.length, 0);
    const rp = u.raport('2026-12'); a.equal(rp.sprzedaz.ile, 4); const oczek = u.d.faktury.filter((x) => x.rodzaj !== 'PRO' && x.status === 'przyjeta' && x.data.startsWith('2026-12')).reduce((q, x) => q + require('../lib/rachunek').kwoty(x).razem.brutto, 0); a.equal(rp.sprzedaz.brutto, oczek); a.equal(rp.stawki.reduce((q, x) => q + x.brutto, 0), oczek); a.equal(rp.koszty.ile, 3); a.equal(rp.koszty.netto, 126000);
    u.daj(id).nabywca.nazwa = '=HIPERŁĄCZE("x";1)'; const pk = await u.pliki('2026-12'); a.equal(pk.brakXml.length, 0); a.equal(pk.pliki.filter((x) => /xml$/.test(x.nazwa)).length, 7); a.match(pk.pliki[0].tresc, /^\ufeffNumer;/); a.match(pk.pliki[0].tresc, /"'=HIPERŁĄCZE\(""x"";1\)"/); a.match(pk.pliki[0].tresc, /;-20,67;-1,03;-21,70;/); a.ok(pk.pliki.every((x) => !/\.\.|\\/.test(x.nazwa)));
    const ileF = u.d.faktury.length; a.match(await u.podgladSzkicu({ ...f0(), pozycje: [{ nazwa: 'x', ilosc: '', cena: 'a', stawka: '23' }] }), /SZKIC/); a.equal(u.d.faktury.length, ileF);
    // naruszony plik
    const n = u.szkic(f0()); await u.wystaw(n, 'offline'); u.m.zapiszPlik('xml', n, '<x/>'); await a.rejects(u.doslij(n), /zmieniony/);
    // bez sejfu: klucz bez hasła odrzucony, z hasłem pyta po ponownym starcie
    const kat2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-')), t = P.certyfikatTestowy(firma.nip, 'X'); const v = new Usluga({ magazyn: new Magazyn(kat2), srodowisko: 'test', sejf: null }); a.throws(() => v.certyfikatWczytaj('logowanie', t.cert, t.klucz, ''), /hasłem/);
    v.certyfikatTestowy === undefined || (v.firma({ ...v.d.firma, ...firma, rachunek: '' }), v.certyfikatTestowy()); const v2 = new Usluga({ magazyn: new Magazyn(kat2), srodowisko: 'test', sejf: null }); a.throws(() => v2.certyfikat('logowanie'), /HASLO/);
    const pr = new Usluga({ magazyn: new Magazyn(fs.mkdtempSync(path.join(os.tmpdir(), 'fv-'))), srodowisko: 'prod', sejf }); pr.firma({ ...pr.d.firma, ...firma, rachunek: '' }); await a.rejects(pr.wystaw(pr.szkic({ ...pr.nowa(), nabywca: faktura().nabywca, pozycje: faktura().pozycje })), /wyłączona/);
  } finally { s.stop(); }
});
