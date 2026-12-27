const test = require('node:test'), a = require('node:assert/strict'), crypto = require('crypto'), { SignedXml } = require('xml-crypto'), { DOMParser } = require('@xmldom/xmldom');
const P = require('../lib/podpis'), F = require('../lib/fa3'), { Ksef } = require('../lib/ksef'), { faktura } = require('./dane');
const { serwer } = require('./zamiennik');
const T = '2026-12-21T10:00:00Z', nip = '5265877635';
const para = () => { const t = P.certyfikatTestowy(nip, 'Firma Żółć'); return P.wczytaj(t.cert, t.klucz); };
const ecPara = () => { const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); return { cert: para().cert, klucz: privateKey }; };
test('certyfikat testowy i hasła', () => {
  const t = P.certyfikatTestowy(nip, 'Firma'); const p = P.wczytaj(t.cert, t.klucz); a.match(p.cert.subject, /VATPL-5265877635/); const z = para().cert.subject; a.match(z, /O=Firma Żółć(\n|$)/); a.match(z, /CN=TEST Firma Żółć(\n|$)/); // polskie litery w nazwie firmy
  const enc = p.klucz.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: 'abc' });
  P.wczytaj(t.cert, enc, 'abc'); a.throws(() => P.wczytaj(t.cert, enc, 'zle'), /Hasło/); a.throws(() => P.wczytaj(t.cert, enc), /Hasło/);
  a.throws(() => P.wczytaj(t.cert, P.certyfikatTestowy(nip, 'X').klucz), /nie pasuje/); a.throws(() => P.wczytaj('x', 'y'), /certyfikatu/);
});
test('podpis XAdES potwierdza niezależna biblioteka', () => {
  const p = para(), x = P.zadanieLogowania('20261221-CR-1', nip, p);
  const spr = (xml) => { const s = new SignedXml({ publicCert: p.cert.toString() }); s.loadSignature(new DOMParser().parseFromString(xml, 'text/xml').getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature')[0]); try { return s.checkSignature(xml); } catch { return false; } };
  a.equal(spr(x), true); a.equal(spr(x.replace(nip, '1111111111')), false);
});
test('kody QR', () => {
  const s = P.skrot('<a/>'); a.match(P.linkFaktury('https://qr-test.ksef.mf.gov.pl', nip, '2026-02-01', s), /\/invoice\/5265877635\/01-02-2026\/[\w-]{43}$/);
  for (const p of [para(), ecPara()]) {
    const l = P.linkCertyfikatu('https://qr-test.ksef.mf.gov.pl', nip, s, p), i = l.lastIndexOf('/'), sig = Buffer.from(l.slice(i + 1), 'base64url'), d = Buffer.from(l.slice(8, i)), pub = crypto.createPublicKey(p.klucz);
    a.ok(crypto.verify('sha256', d, p.klucz.asymmetricKeyType === 'ec' ? { key: pub, dsaEncoding: 'ieee-p1363' } : { key: pub, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, sig));
  }
});
test('wysyłka, duplikat, odrzucenie, koszty, awaria', async () => {
  const s = await serwer(); try {
    const k = new Ksef({ api: s.url, nip, para: para(), odstep: 5 });
    const x = F.zbuduj(faktura(), T); let ref;
    const w = await k.wyslij(x, { zapisz: (r) => { ref = r; } }); a.equal(w.stan, 'przyjeta'); a.match(w.numerKsef, /^5265877635-/); a.match(w.upo, /UPO/); a.ok(ref.faktura);
    a.equal(s.przyjete[0].xml, x);
    a.equal((await k.wyslij(x)).numerKsef, w.numerKsef); a.equal(s.przyjete.length, 1);
    const inna = await k.wyslij(F.zbuduj(faktura({ uwagi: 'inna treść' }), T)); a.equal(inna.stan, 'odrzucona'); a.match(inna.powod, /Zmień numer/);
    a.equal((await k.wyslij('<Faktura/>')).kod, 450);
    await k.wyslij(F.zbuduj(faktura({ numer: 'FV/2' }), T), { offline: true }); a.equal(s.przyjete[1].offline, true);
    const c = await k.koszty('2026-01-01T00:00:00Z'); a.equal(c.faktury.length, 3); a.ok(c.hwm); a.match(await k.faktura(c.faktury[0].ksefNumber), /<Faktura/);
    a.equal(s.logowania, 1);
    s.urwij = true; await a.rejects(k.wyslij(F.zbuduj(faktura({ numer: 'FV/3' }), T)), (e) => e.siec && e.niepewny); s.urwij = false;
    a.equal((await k.wyslij(F.zbuduj(faktura({ numer: 'FV/3' }), T))).stan, 'przyjeta'); a.equal(s.przyjete.length, 3);
  } finally { s.stop(); }
  const m = new Ksef({ api: 'http://127.0.0.1:1', nip, para: para() }); await a.rejects(m.wyslij('x'), (e) => e.siec && !e.niepewny);
});
