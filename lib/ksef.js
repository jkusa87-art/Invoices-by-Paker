'use strict';
/* Klient KSeF API 2.0: logowanie certyfikatem, wysyłka w sesji interaktywnej, UPO, faktury kosztowe. */
const crypto = require('crypto');
const P = require('./podpis');

const SRODOWISKA = {
  test: { nazwa: 'Testowe', api: 'https://api-test.ksef.mf.gov.pl/v2', qr: 'https://qr-test.ksef.mf.gov.pl', czynne: true },
  // Odblokować dopiero po przejściu prób na środowisku testowym i przedprodukcyjnym.
  prod: { nazwa: 'Produkcyjne', api: 'https://api.ksef.mf.gov.pl/v2', qr: 'https://qr.ksef.mf.gov.pl', czynne: false },
};
const spij = (ms) => new Promise((r) => setTimeout(r, ms));

class BladKsef extends Error {
  /** siec: brak połączenia lub awaria serwera, można ponowić; niepewny: żądanie mogło dotrzeć. */
  constructor(msg, d = {}) { super(msg); this.name = 'BladKsef'; Object.assign(this, d); }
}

class Ksef {
  constructor({ api, nip, para, pobierz = fetch, odstep = 1000 }) { Object.assign(this, { api, nip, para, pobierz, odstep }); this.dostep = null; this.odswiez = null; }

  async wolaj(metoda, sciezka, { json, xml, token, tekst, prob = 3 } = {}) {
    const h = { Accept: tekst ? 'application/xml' : 'application/json', 'X-Error-Format': 'problem-details' };
    if (token) h.Authorization = 'Bearer ' + token;
    let body;
    if (json) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (xml) { h['Content-Type'] = 'application/xml'; body = xml; }
    let o;
    try { o = await this.pobierz(this.api + sciezka, { method: metoda, headers: h, body, signal: AbortSignal.timeout(30000), redirect: 'error' }); } catch (e) {
      throw new BladKsef('Brak połączenia z KSeF. Sprawdź internet i spróbuj ponownie.', { siec: true, powod: e.message });
    }
    if (o.status === 429 && prob > 1) {
      const s = Math.min(Number(o.headers.get('retry-after')) || 5, 60);
      await spij(s * this.odstep);
      return this.wolaj(metoda, sciezka, { json, xml, token, tekst, prob: prob - 1 });
    }
    const t = await o.text();
    if (!o.ok) throw new BladKsef(this.opisBledu(o.status, t), { status: o.status, siec: o.status >= 500 || o.status === 429, tresc: t.slice(0, 2000) });
    if (tekst) return { tekst: t, skrot: P.skrot(t) };
    return t ? JSON.parse(t) : {};
  }
  opisBledu(status, t) {
    let s = '';
    try {
      const j = JSON.parse(t);
      const l = (j.exception && j.exception.exceptionDetailList) || j.errors || [];
      s = l.map((x) => [x.exceptionDescription || x.description || x.message, ...(x.details || [])].filter(Boolean).join(' ')).join('; ') || j.detail || j.title || '';
    } catch { /* odpowiedź nie jest JSON-em */ }
    const w = { 401: 'KSeF nie przyjął logowania', 403: 'Brak uprawnień w KSeF', 429: 'KSeF ogranicza liczbę zapytań, spróbuj za chwilę' }[status] || (status >= 500 ? 'KSeF ma chwilową awarię' : 'KSeF odrzucił żądanie');
    return `${w} (${status})${s ? ': ' + s : '.'}`;
  }

  async zaloguj() {
    const w = await this.wolaj('POST', '/auth/challenge');
    const x = P.zadanieLogowania(w.challenge, this.nip, this.para, new Date(w.timestamp));
    const o = await this.wolaj('POST', '/auth/xades-signature', { xml: x });
    const t = o.authenticationToken.token;
    for (let i = 0; ; i++) {
      const { status } = await this.wolaj('GET', `/auth/rev2/${encodeURIComponent(o.referenceNumber)}`, { token: t });
      if (status.code === 200) break;
      if (status.code !== 100) throw new BladKsef(`Logowanie do KSeF nie powiodło się: ${status.description} ${(status.details || []).join(' ')}`.trim(), { status: status.code });
      if (i > 60) throw new BladKsef('KSeF zbyt długo sprawdza certyfikat. Spróbuj ponownie za kilka minut.', { siec: true });
      await spij(this.odstep);
    }
    const z = await this.wolaj('POST', '/auth/token/redeem', { token: t });
    this.dostep = z.accessToken; this.odswiez = z.refreshToken;
  }
  async token() {
    const zyje = (t) => t && new Date(t.validUntil).getTime() - Date.now() > 60000;
    if (zyje(this.dostep)) return this.dostep.token;
    if (zyje(this.odswiez)) {
      try { this.dostep = (await this.wolaj('POST', '/auth/token/refresh', { token: this.odswiez.token })).accessToken; return this.dostep.token; } catch (e) { if (e.siec) throw e; }
    }
    await this.zaloguj();
    return this.dostep.token;
  }

  async kluczSzyfrowania() {
    const teraz = Date.now();
    const l = (await this.wolaj('GET', '/security/public-key-certificates'))
      .filter((c) => c.usage.includes('SymmetricKeyEncryption') && Date.parse(c.validFrom) <= teraz && Date.parse(c.validTo) > teraz)
      .sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom));
    if (!l.length) throw new BladKsef('KSeF nie udostępnił klucza szyfrującego.', { siec: true });
    return l[0];
  }

  /**
   * Wysyła jeden dokument. `zapisz` dostaje numery referencyjne, zanim zaczniemy czekać na wynik,
   * żeby po przerwaniu dało się wrócić do sprawdzania stanu zamiast wysyłać drugi raz.
   */
  async wyslij(xml, { offline = false, zapisz = () => {} } = {}) {
    const token = await this.token();
    const ck = await this.kluczSzyfrowania();
    const klucz = crypto.randomBytes(32), iv = crypto.randomBytes(16);
    const pub = new crypto.X509Certificate(Buffer.from(ck.certificate, 'base64')).publicKey;
    const sesja = await this.wolaj('POST', '/sessions/online', { token, json: {
      formCode: { systemCode: 'FA (3)', schemaVersion: '1-0E', value: 'FA' },
      encryption: { encryptedSymmetricKey: crypto.publicEncrypt({ key: pub, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, klucz).toString('base64'), initializationVector: iv.toString('base64'), publicKeyId: ck.publicKeyId },
    } });
    const jawny = Buffer.from(xml, 'utf8');
    const sz = crypto.createCipheriv('aes-256-cbc', klucz, iv);
    const tajny = Buffer.concat([sz.update(jawny), sz.final()]);
    const h = (b) => crypto.createHash('sha256').update(b).digest('base64');
    let f;
    try {
      f = await this.wolaj('POST', `/sessions/online/${encodeURIComponent(sesja.referenceNumber)}/invoices`, { token, prob: 1, json: {
        invoiceHash: h(jawny), invoiceSize: jawny.length, encryptedInvoiceHash: h(tajny), encryptedInvoiceSize: tajny.length, encryptedInvoiceContent: tajny.toString('base64'), offlineMode: offline,
      } });
    } catch (e) { if (e.siec && e.status !== 429) e.niepewny = true; throw e; }
    const ref = { sesja: sesja.referenceNumber, faktura: f.referenceNumber };
    await zapisz(ref);
    try { await this.wolaj('POST', `/sessions/online/${encodeURIComponent(ref.sesja)}/close`, { token }); } catch { /* sesja zamknie się sama po 12 godzinach */ }
    return this.wynik(ref, xml);
  }

  /** Czeka na decyzję KSeF: {stan: 'przyjeta' | 'odrzucona' | 'czeka', ...}. */
  async wynik(ref, xml, prob = 30) {
    const sc = `/sessions/${encodeURIComponent(ref.sesja)}/invoices/${encodeURIComponent(ref.faktura)}`;
    for (let i = 0; i < prob; i++) {
      const s = await this.wolaj('GET', sc, { token: await this.token() });
      const kod = s.status.code;
      if (kod === 200 && s.ksefNumber) {
        let upo = null;
        try { upo = (await this.wolaj('GET', sc + '/upo', { token: await this.token(), tekst: true })).tekst; } catch { /* UPO można pobrać później */ }
        return { stan: 'przyjeta', numerKsef: s.ksefNumber, przyjeto: s.acquisitionDate || s.invoicingDate, tryb: s.invoicingMode, upo };
      }
      if (kod === 440) return this.duplikat(s, xml);
      if (kod >= 400) return { stan: 'odrzucona', kod, powod: [s.status.description, ...(s.status.details || [])].join(' ') };
      await spij(this.odstep * Math.min(1 + i / 5, 4));
    }
    return { stan: 'czeka' };
  }
  /** Ten numer już jest w KSeF. Jeśli to dokładnie nasz dokument, poprzednia wysyłka się udała. */
  async duplikat(s, xml) {
    const nr = s.status.extensions && s.status.extensions.originalKsefNumber;
    if (nr) {
      try {
        const d = await this.wolaj('GET', `/invoices/ksef/${encodeURIComponent(nr)}`, { token: await this.token(), tekst: true });
        if (d.skrot === P.skrot(xml)) return { stan: 'przyjeta', numerKsef: nr, przyjeto: null, upo: null };
      } catch (e) { if (e.siec) throw e; }
    }
    return { stan: 'odrzucona', kod: 440, powod: 'Faktura o tym numerze jest już w KSeF. Zmień numer i wystaw ponownie.' };
  }

  /** Metadane faktur kosztowych od podanej chwili (przyrostowo, oknami po 80 dni). */
  async koszty(od) {
    const wynik = new Map();
    let from = new Date(od), hwm = null;
    // KSeF udostępnia dane z niewielkim opóźnieniem (hwm); pytanie o późniejszy początek odrzuca kodem 21183
    while (from.getTime() < Date.now() && !(hwm && from.getTime() >= Date.parse(hwm))) {
      const to = new Date(Math.min(from.getTime() + 80 * 864e5, Date.now()));
      let start = from.toISOString(), str = 0;
      for (;;) {
        let o;
        try { o = await this.wolaj('POST', `/invoices/query/metadata?sortOrder=Asc&pageOffset=${str}&pageSize=250`, { token: await this.token(), json: { subjectType: 'Subject2', dateRange: { dateType: 'PermanentStorage', from: start, to: to.toISOString(), restrictToPermanentStorageHwmDate: true } } }); } catch (e) { if (e.status === 400 && /21183/.test(e.tresc || '')) return { faktury: [...wynik.values()], hwm }; throw e; }
        for (const f of o.invoices) wynik.set(f.ksefNumber, f);
        hwm = o.permanentStorageHwmDate || hwm;
        if (!o.hasMore) break;
        if (o.isTruncated) { start = o.invoices[o.invoices.length - 1].permanentStorageDate; str = 0; } else str++;
      }
      from = to;
    }
    return { faktury: [...wynik.values()], hwm };
  }
  async faktura(numer) { return (await this.wolaj('GET', `/invoices/ksef/${encodeURIComponent(numer)}`, { token: await this.token(), tekst: true })).tekst; }
}

module.exports = { Ksef, BladKsef, SRODOWISKA };
