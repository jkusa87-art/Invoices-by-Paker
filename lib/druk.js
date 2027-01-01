'use strict';
/* Wygląd faktury (podgląd, wydruk, PDF) i odczyt cudzych faktur z XML. */
const QR = require('./paker-qr'), R = require('./rachunek');
const e = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FORMY = { 1: 'gotówka', 2: 'karta', 3: 'bon', 4: 'czek', 5: 'kredyt', 6: 'przelew', 7: 'płatność mobilna' };
const il = (t) => String(t).replace('.', ',');
const stawka = (s) => (R.STAWKI[s] ? R.STAWKI[s].opis : /^\d+$/.test(s) ? s + '%' : s);

function strona(t, o) {
  const id = o.nip ? 'NIP: ' + o.nip : o.typ === 'ue' ? `VAT UE: ${o.kraj}${o.nr}` : o.typ === 'inny' ? 'Identyfikator: ' + o.nr : '';
  return `<div class="str"><h2>${t}</h2><b>${e(o.nazwa)}</b>${o.adres1 ? '<br>' + e(o.adres1) : ''}${o.adres2 ? '<br>' + e(o.adres2) : ''}${id ? '<br>' + e(id) : ''}${o.email ? '<br>' + e(o.email) : ''}${o.telefon ? '<br>tel. ' + e(o.telefon) : ''}</div>`;
}
function tabela(poz, ceny, vat) {
  const b = ceny === 'brutto';
  return `<table class="poz"><thead><tr><th>Lp.</th><th class="l">Nazwa</th><th>Ilość</th><th>J.m.</th><th>Cena ${b ? 'brutto' : vat ? 'netto' : ''}</th>${vat ? '<th>VAT</th>' : ''}<th>Wartość ${b ? 'brutto' : vat ? 'netto' : ''}</th></tr></thead><tbody>`
    + poz.map((p, i) => `<tr><td>${p.lp || i + 1}</td><td class="l">${e(p.nazwa)}${p.gtu || p.pkwiu ? `<small>${e([p.gtu, p.pkwiu && 'PKWiU ' + p.pkwiu].filter(Boolean).join(' · '))}</small>` : ''}</td><td>${e(il(p.ilosc))}</td><td>${e(p.jm)}</td><td>${e(cena(p.cena))}</td>${vat ? `<td>${e(stawka(p.stawka))}</td>` : ''}<td>${R.ladnie(p.wartosc != null ? p.wartosc : R.wartosc(p) || 0)}</td></tr>`).join('') + '</tbody></table>';
}
function cena(c) { const w = R.liczbaXml(c, 8) || '0', [a, b = ''] = w.split('.'); return a.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + ',' + b.padEnd(2, '0'); }

// Kod QR jako rysunek wektorowy: czarne odcinki na białym tle, margines 1 moduł
function kodQr(tekst) {
  const q = QR(0, 'M'); q.addData(tekst); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0, p; x < n; x++) if (q.isDark(y, x)) { for (p = x; x < n && q.isDark(y, x);) x++; d += `M${p + 1} ${y + 1.5}h${x - p}`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 2}v${n + 2}H0z"/><path stroke="#000" d="${d}"/></svg>`;
}

async function fakturaHtml(f, { kody = [], test = false, szkic = false } = {}) {
  const k = f.kwotyXml || R.kwoty(f), w = f.waluta || 'zł', kor = f.rodzaj === 'KOR', pl = f.platnosc || {};
  const vat = k.stawki.some((s) => s.stawka !== 'zw') || f.sprzedawca.vat !== false;
  const tyt = { VAT: 'Faktura', KOR: 'Faktura korygująca', PRO: 'Faktura pro forma' }[f.rodzaj] || 'Faktura';
  const uwagi = [f.metodaKasowa && 'metoda kasowa', f.odwrotne && 'odwrotne obciążenie', f.mpp && 'mechanizm podzielonej płatności', f.zwolnienie && f.zwolnienie.tekst && 'Podstawa zwolnienia z VAT: ' + f.zwolnienie.tekst, f.rodzaj === 'PRO' && 'Dokument nie jest fakturą w rozumieniu ustawy o VAT.', f.uwagi].filter(Boolean);
  const svg = kody.map((q) => `<figure${q.opis === 'CERTYFIKAT' ? ' class="duzy"' : ''}>${kodQr(q.link)}<figcaption>${e(q.opis)}</figcaption></figure>`);
  const przedNab = kor && f.kor.przedNabywca && R.kluczNabywcy(f.kor.przedNabywca) !== R.kluczNabywcy(f.nabywca);
  let tresc = '';
  if (kor && !f.kwotyXml) {
    const zm = (l, d) => l.map((p, i) => ({ ...p, lp: i + 1 })).filter((p, i) => !d[i] || R.kluczPozycji(p) !== R.kluczPozycji(d[i]));
    const a = zm(f.kor.przedPozycje, f.pozycje), b = zm(f.pozycje, f.kor.przedPozycje);
    if (a.length) tresc += '<h3>Przed korektą</h3>' + tabela(a, f.ceny, vat);
    if (b.length) tresc += '<h3>Po korekcie</h3>' + tabela(b, f.ceny, vat);
  } else tresc = tabela(f.pozycje, f.ceny, vat);
  const zapl = pl.oplacona ? 'Zapłacono' : kor ? (k.razem.brutto < 0 ? 'Do zwrotu' : 'Do dopłaty') : 'Do zapłaty';
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${e(tyt)} ${e(f.numer)}</title><style>
@page{size:A4;margin:14mm 14mm 16mm}*{box-sizing:border-box}body{font:10.5pt/1.45 "Segoe UI",Inter,"Noto Sans","DejaVu Sans",sans-serif;color:#1a202c;margin:0;background:#fff}
@media screen{body{max-width:210mm;margin:0 auto;padding:14mm}}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:10mm;border-bottom:2px solid #dd6b20;padding-bottom:4mm}h1{font-size:19pt;line-height:1.15;margin:0}h1 span{display:block;font-size:12.5pt;font-weight:600;margin-top:1.5mm;overflow-wrap:anywhere}
dl{display:grid;grid-template-columns:auto auto;gap:.6mm 4mm;margin:0;white-space:nowrap}dt{color:#4a5568}dd{margin:0;text-align:right;font-weight:600}
.strony{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin:6mm 0}h2,h3{font-size:10.5pt;color:#4a5568;margin:0 0 1mm;font-weight:600}h3{margin-top:5mm}.str{overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th{font-weight:600;text-align:right;border-bottom:1.5px solid #2d3748;padding:1.6mm 1.5mm;font-size:9.5pt}td{text-align:right;padding:1.6mm 1.5mm;border-bottom:1px solid #e2e8f0;vertical-align:top;white-space:nowrap}
.l{text-align:left;white-space:normal;overflow-wrap:anywhere;width:45%}small{display:block;color:#4a5568}tr,figure,.dol,.suma{break-inside:avoid}thead{display:table-header-group}
.dol{display:flex;justify-content:space-between;align-items:flex-start;gap:10mm;margin-top:6mm}.stawki{width:auto;min-width:88mm;margin-left:auto}.stawki tr:last-child td{font-weight:700;border-bottom:0}
.suma{margin-top:4mm;text-align:right;font-size:15pt;font-weight:700}.plat{overflow-wrap:anywhere}.uw{margin-top:6mm}.uw p{margin:0 0 1mm;overflow-wrap:anywhere}.kor{margin:0 0 4mm}
.kody{display:flex;gap:10mm;margin-top:8mm}figure{margin:0;text-align:center;max-width:62mm}figure svg{width:36mm;height:36mm;display:block;margin:0 auto}figure.duzy svg{width:54mm;height:54mm}figcaption{font-size:8.5pt;margin-top:1mm;overflow-wrap:anywhere}
.pas{background:#fffaf0;border:1px solid #dd6b20;color:#7b341e;padding:2mm 3mm;margin-bottom:5mm;font-weight:600}</style></head><body>
${test ? '<div class="pas">DOKUMENT TESTOWY – bez skutków prawnych</div>' : ''}${szkic ? '<div class="pas">SZKIC – ten dokument nie został wystawiony</div>' : ''}
<header><h1>${tyt}<span>${e(f.numer)}</span></h1><dl><dt>Data wystawienia</dt><dd>${e(f.data)}</dd>${f.miejsce ? `<dt>Miejsce</dt><dd>${e(f.miejsce)}</dd>` : ''}${f.dataSprzedazy ? `<dt>Data sprzedaży</dt><dd>${e(f.dataSprzedazy)}</dd>` : ''}</dl></header>
<div class="strony">${strona('Sprzedawca', f.sprzedawca)}${strona('Nabywca', f.nabywca)}</div>
${kor ? `<p class="kor">Dotyczy faktury <b>${e(f.kor.numer)}</b> z dnia ${e(f.kor.data)}${f.kor.numerKsef ? `<br>Numer KSeF: ${e(f.kor.numerKsef)}` : ''}<br>Przyczyna: ${e(f.kor.przyczyna)}${przedNab ? `<br>Poprzednie dane nabywcy: ${e([f.kor.przedNabywca.nazwa, f.kor.przedNabywca.adres1, f.kor.przedNabywca.adres2].filter(Boolean).join(', '))}` : ''}</p>` : ''}
${tresc}
<div class="dol"><div class="plat">${pl.forma ? `Forma płatności: <b>${e(FORMY[pl.forma] || pl.forma)}</b>` : ''}${pl.termin && !pl.oplacona ? `<br>Termin płatności: <b>${e(pl.termin)}</b>` : ''}${pl.rachunek && !pl.oplacona ? `<br>Rachunek: <b>${e(String(pl.rachunek).replace(/[\s-]/g, '').replace(/^(\d\d)/, '$1 ').replace(/(\d{4})(?=\d)/g, '$1 '))}</b>${pl.bank ? '<br>' + e(pl.bank) : ''}` : ''}</div>
<div>${vat ? `<table class="stawki"><thead><tr><th>Stawka</th><th>Netto</th><th>VAT</th><th>Brutto</th></tr></thead><tbody>${k.stawki.map((s) => `<tr><td>${e(stawka(s.stawka))}</td><td>${R.ladnie(s.netto)}</td><td>${R.ladnie(s.vat)}</td><td>${R.ladnie(s.brutto)}</td></tr>`).join('')}<tr><td>${kor ? 'Różnica' : 'Razem'}</td><td>${R.ladnie(k.razem.netto)}</td><td>${R.ladnie(k.razem.vat)}</td><td>${R.ladnie(k.razem.brutto)}</td></tr></tbody></table>` : ''}<div class="suma">${zapl}: ${R.ladnie(kor && !pl.oplacona ? Math.abs(k.razem.brutto) : k.razem.brutto)} ${e(w)}</div></div></div>
${uwagi.length ? `<div class="uw">${uwagi.map((u) => `<p>${e(u)}</p>`).join('')}</div>` : ''}
${svg.length ? `<div class="kody">${svg.join('')}</div>` : ''}</body></html>`;
}

/* Prosty odczyt XML FA: tylko to, co pokazujemy. Dokument przeszedł walidację w KSeF. */
function drzewo(xml) {
  const kor = { n: '', d: [], t: '' }, st = [kor];
  const od = (t) => t.replace(/&(lt|gt|quot|apos|amp|#x[\da-f]+|#\d+);/gi, (m, c) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[c.toLowerCase()] || String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1))));
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w.:-]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const g = st[st.length - 1];
    if (m[1] != null) g.t += m[1];
    else if (m[6] != null) g.t += od(m[6]);
    else if (m[3]) { if (m[2]) { if (st.length > 1) st.pop(); } else { const x = { n: m[3].split(':').pop(), d: [], t: '' }; g.d.push(x); if (!m[5]) st.push(x); } }
  }
  return kor;
}
function zXml(xml) {
  const root = drzewo(xml).d.find((x) => x.n === 'Faktura');
  if (!root) throw new Error('Tej faktury nie da się pokazać (inny format niż FA). Zapisz ją jako XML.');
  const z = (w, ...s) => { let x = w; for (const n of s) { x = x && x.d.find((q) => q.n === n); } return x; };
  const t = (w, ...s) => { const x = z(w, ...s); return x ? x.t.trim() : ''; };
  const wsz = (w, n) => (w ? w.d.filter((x) => x.n === n) : []);
  const fa = z(root, 'Fa'), g = (n) => { const w = R.dziesietna(t(fa, n) || '0', 2); return w === null ? 0 : Number(w); };
  const kto = (p) => { const i = z(p, 'DaneIdentyfikacyjne'); return { nip: t(i, 'NIP'), typ: t(i, 'NIP') ? 'nip' : t(i, 'NrVatUE') ? 'ue' : t(i, 'NrID') ? 'inny' : 'brak', kraj: t(i, 'KodUE'), nr: t(i, 'NrVatUE') || t(i, 'NrID'), nazwa: t(i, 'Nazwa'), adres1: t(p, 'Adres', 'AdresL1'), adres2: t(p, 'Adres', 'AdresL2'), email: t(p, 'DaneKontaktowe', 'Email'), telefon: t(p, 'DaneKontaktowe', 'Telefon') }; };
  const stawki = [];
  const inne = { P_13_4: ['ryczałt taxi', 'P_14_4'], P_13_5: ['OSS', 'P_14_5'], P_13_10: ['oo'], P_13_11: ['marża'] };
  for (const s of R.KOLEJNOSC_KODOW) { const d = R.STAWKI[s]; if (z(fa, d.n)) { const n = g(d.n), v = d.v ? g(d.v) : 0; stawki.push({ stawka: s, netto: n, vat: v, brutto: n + v }); } }
  for (const [n, [op, v]] of Object.entries(inne)) if (z(fa, n)) { const a = g(n), b = v ? g(v) : 0; stawki.push({ stawka: op, netto: a, vat: b, brutto: a + b }); }
  const wiersze = wsz(fa, 'FaWiersz'), brutto = wiersze.some((x) => t(x, 'P_11A')) && !wiersze.some((x) => t(x, 'P_11'));
  const pl = z(fa, 'Platnosc'), dk = z(fa, 'DaneFaKorygowanej'), rodz = t(fa, 'RodzajFaktury');
  const war = (x) => { const w = R.dziesietna(t(x, 'P_11') || t(x, 'P_11A') || '0', 2); return w === null ? 0 : Number(w); };
  const an = z(fa, 'Adnotacje');
  return {
    rodzaj: rodz.startsWith('KOR') ? 'KOR' : 'VAT', numer: t(fa, 'P_2'), data: t(fa, 'P_1'), dataSprzedazy: t(fa, 'P_6'), miejsce: t(fa, 'P_1M'), waluta: t(fa, 'KodWaluty') === 'PLN' ? 'zł' : t(fa, 'KodWaluty'),
    sprzedawca: kto(z(root, 'Podmiot1')), nabywca: kto(z(root, 'Podmiot2')), ceny: brutto ? 'brutto' : 'netto',
    pozycje: wiersze.map((x) => ({ lp: t(x, 'NrWierszaFa'), nazwa: t(x, 'P_7') + (t(x, 'StanPrzed') ? ' (stan przed korektą)' : ''), jm: t(x, 'P_8A'), ilosc: t(x, 'P_8B'), cena: t(x, 'P_9A') || t(x, 'P_9B') || '0', stawka: t(x, 'P_12'), gtu: t(x, 'GTU'), wartosc: war(x) })),
    kwotyXml: { stawki, razem: { netto: stawki.reduce((s, x) => s + x.netto, 0), vat: stawki.reduce((s, x) => s + x.vat, 0), brutto: g('P_15') } },
    platnosc: { forma: t(pl, 'FormaPlatnosci') || t(pl, 'OpisPlatnosci'), termin: t(pl, 'TerminPlatnosci', 'Termin'), rachunek: t(pl, 'RachunekBankowy', 'NrRB'), bank: t(pl, 'RachunekBankowy', 'NazwaBanku'), oplacona: t(pl, 'Zaplacono') === '1' },
    mpp: t(an, 'P_18A') === '1', odwrotne: t(an, 'P_18') === '1', metodaKasowa: t(an, 'P_16') === '1',
    zwolnienie: { tekst: ['A', 'B', 'C'].map((x) => t(an, 'Zwolnienie', 'P_19' + x)).find(Boolean) || '' },
    uwagi: wsz(fa, 'DodatkowyOpis').map((x) => t(x, 'Klucz') + ': ' + t(x, 'Wartosc')).join('; '),
    kor: dk ? { numer: t(dk, 'NrFaKorygowanej'), data: t(dk, 'DataWystFaKorygowanej'), numerKsef: t(dk, 'NrKSeFFaKorygowanej'), przyczyna: t(fa, 'PrzyczynaKorekty') } : { numer: '', data: '', przyczyna: '' },
  };
}
module.exports = { fakturaHtml, zXml };
