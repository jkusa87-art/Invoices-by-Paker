/* Lokalny zamiennik KSeF do prób: sprawdza podpis, szyfrowanie, skróty i schemat. */
const http = require('http'), crypto = require('crypto'), { SignedXml } = require('xml-crypto'), { DOMParser } = require('@xmldom/xmldom');
const P = require('../lib/podpis'), F = require('../lib/fa3'), { faktura } = require('./dane');
exports.serwer = async (port = 0) => {
  const mf = P.certyfikatTestowy('5260250274', 'Ministerstwo'), mp = P.wczytaj(mf.cert, mf.klucz), h = (b) => crypto.createHash('sha256').update(b).digest('base64');
  const st = { przyjete: [], logowania: 0, urwij: false, status: {}, sesje: {} }; let n = 0, stron = 0;
  const kosztXml = (i) => F.zbuduj(faktura({ numer: 'HURT/' + i, sprzedawca: { nip: '1111111111', nazwa: 'Hurtownia Części ' + i, adres1: 'ul. Składowa ' + i, adres2: '90-001 Łódź' }, nabywca: { typ: 'nip', nip: '5265877635', nazwa: 'Serwis', adres1: 'x' }, pozycje: [{ nazwa: 'Matryca 15,6"', jm: 'szt.', ilosc: String(i), cena: '210', stawka: '23' }] }), '2026-12-10T10:00:00Z');
  const koszt = (i) => ({ ksefNumber: `1111111111-2026121${i}-0100001AF62${i}-A${i}`, invoiceNumber: 'HURT/' + i, issueDate: `2026-12-1${i}`, invoicingDate: '2026-12-10T10:00:00Z', acquisitionDate: '2026-12-10T10:00:00Z', permanentStorageDate: '2026-12-10T10:00:00Z', seller: { nip: '1111111111', name: 'Hurtownia Części ' + i }, buyer: { identifier: { type: 'Nip', value: '5265877635' } }, netAmount: 210 * i, vatAmount: 48.3 * i, grossAmount: 258.3 * i, currency: 'PLN', invoiceType: 'Vat' });
  const srv = http.createServer((q, o) => {
    const b = []; q.on('data', (d) => b.push(d)); q.on('end', async () => {
      const t = Buffer.concat(b).toString(), u = q.url.split('?')[0], j = (k, x) => { o.writeHead(k, { 'Content-Type': 'application/json' }); o.end(JSON.stringify(x)); };
      const tok = { token: 't', validUntil: new Date(Date.now() + 9e5).toISOString() };
      if (u === '/auth/challenge') return j(200, { challenge: 'CR-1', timestamp: new Date().toISOString(), timestampMs: 1, clientIp: '1' });
      if (u === '/auth/xades-signature') {
        const c = /X509Certificate>([^<]+)</.exec(t)[1], s = new SignedXml({ publicCert: new crypto.X509Certificate(Buffer.from(c, 'base64')).toString() });
        s.loadSignature(new DOMParser().parseFromString(t, 'text/xml').getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature')[0]);
        let ok = false; try { ok = s.checkSignature(t); } catch { /* zły podpis */ }
        if (!ok) return j(400, { detail: 'zły podpis' }); st.logowania++; return j(202, { referenceNumber: 'A', authenticationToken: tok });
      }
      if (u === '/auth/rev2/A') return j(200, { status: { code: stron++ ? 200 : 100, description: '' } });
      if (u === '/auth/token/redeem') return j(200, { accessToken: tok, refreshToken: tok });
      if (u === '/security/public-key-certificates') return j(200, [{ certificate: mp.cert.raw.toString('base64'), publicKeyId: 'k', validFrom: '2020-01-01T00:00:00Z', validTo: '2040-01-01T00:00:00Z', usage: ['SymmetricKeyEncryption'] }]);
      if (q.headers.authorization !== 'Bearer t') return j(401, {});
      if (u === '/sessions/online') { const e = JSON.parse(t).encryption, id = 'S' + ++n; st.sesje[id] = { k: crypto.privateDecrypt({ key: mp.klucz, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(e.encryptedSymmetricKey, 'base64')), iv: Buffer.from(e.initializationVector, 'base64') }; return j(201, { referenceNumber: id, validUntil: '' }); }
      let m;
      if ((m = /^\/sessions\/online\/(S\d+)\/invoices$/.exec(u))) {
        const d = JSON.parse(t), s = st.sesje[m[1]], z = Buffer.from(d.encryptedInvoiceContent, 'base64'), c = crypto.createDecipheriv('aes-256-cbc', s.k, s.iv), x = Buffer.concat([c.update(z), c.final()]);
        if (h(x) !== d.invoiceHash || h(z) !== d.encryptedInvoiceHash || x.length !== d.invoiceSize || z.length !== d.encryptedInvoiceSize) return j(400, { detail: 'skrót' });
        const xml = x.toString(), id = 'F' + ++n, nr = (/<P_2>([^<]+)/.exec(xml) || [])[1], juz = st.przyjete.find((p) => p.nr === nr);
        if ((await F.waliduj(xml)).length) st.status[id] = { status: { code: 450, description: 'Błąd weryfikacji semantyki dokumentu faktury' } };
        else if (juz) st.status[id] = { status: { code: 440, description: 'Duplikat faktury', extensions: { originalKsefNumber: juz.k } } };
        else { const k = `5265877635-20261221-0100001AF6${String(n).padStart(2, '0')}-AF`; st.przyjete.push({ nr, xml, k, offline: d.offlineMode }); st.status[id] = { ksefNumber: k, acquisitionDate: new Date().toISOString(), invoicingMode: d.offlineMode ? 'Offline' : 'Online', status: { code: 200, description: 'Sukces' } }; }
        if (st.urwij) return q.socket.destroy();
        return j(202, { referenceNumber: id });
      }
      if (/\/close$/.test(u)) { o.writeHead(204); return o.end(); }
      if (/\/upo$/.test(u)) { o.writeHead(200, { 'Content-Type': 'application/xml' }); return o.end('<UPO/>'); }
      if ((m = /^\/sessions\/S\d+\/invoices\/(F\d+)$/.exec(u))) return j(200, st.status[m[1]]);
      if (u === '/invoices/query/metadata' && Date.parse(JSON.parse(t).dateRange.from) >= Date.now() - 60000) return j(400, { errors: [{ code: 21183, description: 'Zakres' }] });
      if (u === '/invoices/query/metadata') { const s = +new URL(q.url, 'http://x').searchParams.get('pageOffset'); return j(200, { hasMore: s < 2, isTruncated: false, permanentStorageHwmDate: new Date(Date.now() - 60000).toISOString(), invoices: [koszt(s + 1)] }); }
      if ((m = /^\/invoices\/ksef\/(.+)$/.exec(u))) { const p = st.przyjete.find((x) => x.k === m[1]), k = /AF62(\d)/.exec(m[1]); const x = p ? p.xml : k ? kosztXml(+k[1]) : null; if (!x) return j(404, {}); o.writeHead(200, { 'Content-Type': 'application/xml' }); return o.end(x); }
      j(404, {});
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  st.url = 'http://127.0.0.1:' + srv.address().port; st.stop = () => { srv.closeAllConnections(); srv.close(); };
  return st;
};
if (require.main === module) exports.serwer(8099).then((s) => console.log(s.url));
