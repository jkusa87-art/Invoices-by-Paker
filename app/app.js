'use strict';
const R = window.Rachunek, $ = (s, g = document) => g.querySelector(s), $$ = (s, g = document) => [...g.querySelectorAll(s)];
const h = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
let S, widok = 'faktury', brudny = false, filtr = '', szuk = '', argi = [], zywy = null, zajete = 0;
const tresc = $('#tresc'), okno = $('#okno');
const zl = (g) => R.ladnie(g) + ' zł';

async function wolaj(n, ...a) {
  const o = await window.paker.wolaj(n, ...a);
  if (!o.blad) return o.ok;
  const m = /^HASLO:(\w+)/.exec(o.blad);
  if (m) { const haslo = await pytajHaslo(m[1]); if (haslo == null) throw new Error('Bez hasła do klucza nie można połączyć się z KSeF.'); return wolaj(n, ...a); }
  throw new Error(o.blad);
}
let czas;
function info(t) { const i = $('#info'); i.textContent = t; i.classList.add('jest'); clearTimeout(czas); czas = setTimeout(() => i.classList.remove('jest'), 4000); }
function dialog(html, { klasa = '', start } = {}) {
  return new Promise((ok) => {
    okno.className = klasa; okno.innerHTML = html; okno.returnValue = '';
    okno.onclose = () => ok(okno.wynik === undefined ? null : okno.wynik); okno.wynik = undefined;
    $$('[data-zamknij]', okno).forEach((b) => { b.onclick = () => okno.close(); });
    if (start) start(okno, (w) => { okno.wynik = w; okno.close(); });
    okno.showModal();
  });
}
const komunikat = (tyt, t) => dialog(`<h2>${h(tyt)}</h2><div style="white-space:pre-line">${h(t)}</div><div class="rz"><button class="gl" data-zamknij>Rozumiem</button></div>`);
const potwierdz = (tyt, t, tak) => dialog(`<h2>${h(tyt)}</h2><div style="white-space:pre-line">${h(t)}</div><div class="rz"><button data-zamknij>Anuluj</button><button class="gl" id="tak">${h(tak)}</button></div>`, { start: (o, z) => { $('#tak', o).onclick = () => z(true); } });
const pytajHaslo = (r) => dialog(`<form><h2>Hasło do klucza KSeF</h2><p class="kom">Ten komputer nie ma bezpiecznego magazynu haseł, więc hasło trzeba podać po każdym uruchomieniu.</p><label>Hasło do klucza (${r === 'offline' ? 'certyfikat offline' : 'certyfikat do logowania'})<input type="password" id="hs" autofocus></label><p class="blad"></p><div class="rz"><button type="button" data-zamknij>Anuluj</button><button class="gl">Dalej</button></div></form>`, { start: (o, z) => { $('form', o).onsubmit = async (e) => { e.preventDefault(); const w = await window.paker.wolaj('podajHaslo', r, $('#hs', o).value); if (w.blad) $('.blad', o).textContent = w.blad; else z(true); }; } });

/** Uruchamia czynność przycisku: blokuje go, pokazuje postęp, a błąd zamienia na okno. */
async function czyn(b, fn, tekst) {
  zajete++; const t = b && b.textContent; if (b) { b.disabled = true; if (tekst) b.textContent = tekst; }
  try { return await fn(); } catch (e) { await komunikat('Nie udało się', e.message); } finally { zajete--; if (b && b.isConnected) { b.disabled = false; b.textContent = t; } }
}
async function odswiez() { S = await wolaj('stan'); }
async function idz(w, ...a) {
  if (brudny && !(await potwierdz('Porzucić zmiany?', 'Dokument ma niezapisane zmiany.', 'Porzuć'))) return;
  brudny = false; widok = w; argi = a; zywy = null; if (w === 'koszty') { nowe = 0; licznik(); } await odswiez();
  $$('nav>button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.w === (w === 'podglad' || w === 'edytor' ? 'faktury' : w === 'koszt' ? 'koszty' : w)));
  await WIDOKI[w](...a); tresc.scrollTop = 0;
}
const STATUS = { szkic: ['Szkic', ''], kolejka: ['Niewysłana', 'uw'], czeka: ['Czeka na KSeF', 'uw'], offline: ['Offline, do wysłania', 'uw'], przyjeta: ['W KSeF', 'ok'], odrzucona: ['Odrzucona', 'zle'], wystawiona: ['Wystawiona', 'ok'] };
const status = (f) => `<span class="st ${STATUS[f.status][1]}">${STATUS[f.status][0]}</span>`;
const RODZ = { VAT: 'Faktura', KOR: 'Korekta', PRO: 'Pro forma' };
/** Należność za fakturę razem z przyjętymi korektami. */
function naleznosc(f) {
  const kor = S.faktury.filter((k) => k.rodzaj === 'KOR' && k.kor.doId === f.id && ['przyjeta', 'offline', 'czeka'].includes(k.status)).reduce((s, k) => s + k.kwoty.brutto, 0);
  const razem = f.kwoty.brutto + kor; return { razem, zostalo: razem - R.zaplacono(f) };
}
const zyje = (f) => ['przyjeta', 'offline', 'czeka'].includes(f.status);
function platnosc(f) {
  if (f.rodzaj !== 'VAT' || !zyje(f)) return '';
  const { zostalo } = naleznosc(f);
  if (zostalo === 0) return '<span class="st ok">Zapłacona</span>';
  if (zostalo < 0) return `<span class="st uw">Do zwrotu ${zl(-zostalo)}</span>`;
  const po = f.platnosc.termin && f.platnosc.termin < S.dzis;
  return `<span class="st ${po ? 'zle' : ''}">${po ? 'Po terminie' : 'Do zapłaty'} ${zl(zostalo)}</span>`;
}

const WIDOKI = {
  faktury() {
    const zal = S.faktury.filter((f) => f.status === 'offline' || f.status === 'czeka'), pilne = zal.filter((f) => f.doslacDo && f.doslacDo <= S.dzis);
    const dl = S.faktury.filter((f) => f.rodzaj === 'VAT' && zyje(f)), poT = dl.filter((f) => f.platnosc.termin < S.dzis && naleznosc(f).zostalo > 0);
    const gotowe = S.firma.nip && S.firma.nazwa && S.certyfikaty.logowanie;
    tresc.innerHTML = `<div class="gora"><h1>Faktury</h1><button id="pro">Nowa pro forma</button><button class="gl" id="nowa">Nowa faktura</button></div>
${gotowe ? '' : '<div class="pas"><span>Przed pierwszą fakturą uzupełnij dane firmy i dodaj certyfikat KSeF.</span><button id="ust">Otwórz ustawienia</button></div>'}
${zal.length ? `<div class="pas ${pilne.length ? 'zle' : ''}"><span>${pilne.length ? 'Dziś mija termin wysłania do KSeF. ' : ''}Dokumenty czekające na KSeF: ${zal.length}.</span><button id="zal">Wyślij i sprawdź</button></div>` : ''}
<div class="rz" style="margin-bottom:12px"><input id="szuk" placeholder="Szukaj numeru lub nabywcy" value="${h(szuk)}" style="max-width:320px" aria-label="Szukaj"><select id="filtr" style="width:auto" aria-label="Pokaż">${[['', 'Wszystkie'], ['VAT', 'Faktury'], ['KOR', 'Korekty'], ['PRO', 'Pro formy'], ['szkic', 'Szkice'], ['niezapl', 'Niezapłacone'], ['po', `Po terminie (${poT.length})`]].map(([v, t]) => `<option value="${v}" ${v === filtr ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div id="lista"></div>`;
    const rys = () => {
      const q = szuk.toLowerCase();
      const l = S.faktury.filter((f) => (!q || (f.numer + ' ' + (f.nabywca.nazwa || '') + ' ' + (f.nabywca.nip || '')).toLowerCase().includes(q)) && (!filtr || (filtr === 'szkic' ? f.status === 'szkic' : filtr === 'po' ? poT.includes(f) : filtr === 'niezapl' ? dl.includes(f) && naleznosc(f).zostalo > 0 : f.rodzaj === filtr))).reverse();
      $('#lista').innerHTML = l.length ? `<div class="przew"><table><thead><tr><th>Numer</th><th>Data</th><th>Nabywca</th><th class="kw">Brutto</th><th>KSeF</th><th>Płatność</th></tr></thead><tbody>${l.map((f) => `<tr class="kl" tabindex="0" data-id="${f.id}"><td><b>${h(f.status === 'szkic' ? (f.numerAuto === false ? f.numer : 'bez numeru') : f.numer)}</b><small>${RODZ[f.rodzaj]}</small></td><td>${h(f.data || '')}</td><td>${h(f.nabywca.nazwa || '')}</td><td class="kw">${zl(f.kwoty.brutto)}</td><td>${status(f)}</td><td>${platnosc(f)}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="przew pusto">${S.faktury.length ? '<b>Nic nie pasuje</b><p>Zmień szukany tekst albo filtr.</p>' : '<b>Nie ma jeszcze żadnej faktury</b><p>Wystawione dokumenty pojawią się tutaj.</p>'}</div>`;
      $$('#lista tr[data-id]').forEach((t) => { t.onclick = () => { const f = S.faktury.find((x) => x.id === t.dataset.id); idz(f.status === 'szkic' ? 'edytor' : 'podglad', f.status === 'szkic' ? f : f.id); }; t.onkeydown = (e) => { if (e.key === 'Enter') t.click(); }; });
    };
    rys();
    $('#szuk').oninput = (e) => { szuk = e.target.value; rys(); }; $('#filtr').onchange = (e) => { filtr = e.target.value; rys(); };
    $('#nowa').onclick = async () => idz('edytor', await wolaj('nowa', 'VAT')); $('#pro').onclick = async () => idz('edytor', await wolaj('nowa', 'PRO'));
    if ($('#ust')) $('#ust').onclick = () => idz('ustawienia');
    if ($('#zal')) $('#zal').onclick = (e) => czyn(e.target, async () => { const zle = []; for (const f of zal) { try { const w = await wolaj('doslij', f.id); if (w.stan === 'odrzucona') zle.push(`${f.numer}: ${w.powod}`); } catch (x) { zle.push(`${f.numer}: ${x.message}`); } } await idz('faktury'); if (zle.length) await komunikat('Nie wszystko wysłano', zle.join('\n')); else info('Sprawdzono dokumenty w KSeF'); }, 'Wysyłam…');
  },

  edytor(f0) {
    const f = JSON.parse(JSON.stringify(f0)), kor = f.rodzaj === 'KOR', vat = S.firma.vat; zywy = f;
    f.zwolnienie = f.zwolnienie || { typ: 'A', tekst: '' };
    const n = f.nabywca, nazwy = [...new Set(S.produkty.map((p) => p.nazwa).concat(S.faktury.flatMap((x) => x.pozycje.map((p) => p.nazwa)).filter(Boolean).slice(-200)))];
    tresc.innerHTML = `<div class="gora"><h1>${{ VAT: 'Faktura', KOR: 'Korekta faktury ' + h(kor ? f.kor.numer : ''), PRO: 'Pro forma' }[f.rodzaj]}</h1>${f.id ? '<button class="zly" id="usun">Usuń szkic</button>' : ''}<button id="podgl">Podgląd</button><button id="zapisz">Zapisz szkic</button><button class="gl" id="wystaw">${f.rodzaj === 'PRO' ? 'Wystaw pro formę' : 'Wystaw i wyślij do KSeF'}</button></div>
<div class="karta siatka"><label class="s4">Numer<input id="numer" value="${h(f.numer)}"></label><label class="s4">Data wystawienia<input readonly value="${h(S.dzis)}" title="Zawsze dzień wystawienia"></label><label class="s4">Data sprzedaży<input type="date" id="ds" value="${h(f.dataSprzedazy)}" ${kor ? 'readonly' : ''}></label>
${kor ? `<label class="s8">Przyczyna korekty<input id="prz" list="przl" value="${h(f.kor.przyczyna)}"><datalist id="przl"><option>Zwrot towaru<option>Rabat po sprzedaży<option>Błędna cena<option>Błędna ilość<option>Błędne dane nabywcy</datalist></label><label class="s4">Ujęcie w VAT<select id="tk"><option value="">Nie podawaj</option><option value="1">Z datą faktury pierwotnej</option><option value="2">Z datą korekty</option><option value="3">Z inną datą</option></select></label>` : ''}</div>
<div class="karta"><div class="gora"><h2 style="margin:0 auto 0 0">Nabywca</h2>${kor ? '' : `<select id="wybk" style="width:auto;max-width:300px" aria-label="Wybierz klienta"><option value="">Wybierz klienta z listy</option>${[...S.klienci].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl')).map((k) => `<option value="${k.id}">${h(k.nazwa)}</option>`).join('')}</select>`}</div><div id="nab"></div>${kor ? '<p class="kom" style="margin-top:12px">Błędnego NIP-u nie poprawia się korektą danych. Skoryguj fakturę do zera i wystaw nową.</p>' : ''}</div>
<div class="karta"><div class="gora"><h2 style="margin:0 auto 0 0">Pozycje${kor ? ' po korekcie' : ''}</h2>${kor ? '<button id="zero">Skoryguj do zera</button>' : `<select id="ceny" style="width:auto" aria-label="Sposób podawania cen"><option value="netto">Ceny netto</option><option value="brutto">Ceny brutto</option></select>`}</div><div style="overflow-x:auto"><table class="pozycje"><thead><tr><th style="width:34%">Nazwa</th><th style="width:9%">J.m.</th><th style="width:10%">Ilość</th><th style="width:13%">Cena</th><th style="width:15%">VAT</th><th class="kw" style="width:13%">Wartość</th><th style="width:44px"></th></tr></thead><tbody id="poz"></tbody></table></div><datalist id="nazwy">${nazwy.map((x) => `<option value="${h(x)}">`).join('')}</datalist><button class="cichy" id="dodaj">Dodaj pozycję</button><div id="razem" class="razem"></div></div>
<div class="karta siatka"><label class="s4">Forma płatności<select id="forma">${[[6, 'Przelew'], [1, 'Gotówka'], [2, 'Karta'], [7, 'Płatność mobilna']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>${kor ? '' : `<label class="s4">Termin płatności (dni)<input id="dni" inputmode="numeric" value="${h(f.platnosc.dni)}"></label>`}<label class="s4">Rachunek bankowy<input id="rach" value="${h(f.platnosc.rachunek)}"></label>
${f.rodzaj === 'VAT' ? '<label class="tak s12"><input type="checkbox" id="opl">Już zapłacona</label>' : ''}<label class="s12" id="zwb">Podstawa zwolnienia z VAT<span class="rz" style="flex-wrap:nowrap;margin-top:4px"><select id="zwt" style="width:auto"><option value="A">Ustawa</option><option value="B">Dyrektywa</option><option value="C">Inna</option></select><input id="zwx" list="zwl" value="${h(f.zwolnienie.tekst)}" aria-label="Przepis"></span><datalist id="zwl"><option>art. 113 ust. 1 i 9 ustawy o VAT<option>art. 43 ust. 1 pkt 19 ustawy o VAT<option>art. 43 ust. 1 pkt 26 ustawy o VAT<option>art. 43 ust. 1 pkt 29 ustawy o VAT</datalist></label>
${vat ? '<label class="tak s4"><input type="checkbox" id="mpp">Podzielona płatność</label><label class="tak s4"><input type="checkbox" id="mk">Metoda kasowa</label><label class="tak s4"><input type="checkbox" id="oo">Odwrotne obciążenie</label><p class="kom s12" id="mppu" hidden>Kwota przekracza 15 000 zł. Jeśli sprzedajesz towary lub usługi z załącznika nr 15 do ustawy o VAT, zaznacz podzieloną płatność.</p>' : ''}<label class="s12">Uwagi<textarea id="uw" maxlength="256">${h(f.uwagi)}</textarea></label></div>`;
    const zmiana = () => { brudny = true; };
    const nab = () => {
      $('#nab').innerHTML = `<div class="siatka"><label class="s4">Rodzaj<select id="nt" ${kor ? 'disabled' : ''}><option value="nip">Firma z NIP</option><option value="brak">Osoba prywatna</option><option value="ue">Firma z UE</option><option value="inny">Firma spoza UE</option></select></label>
${n.typ === 'nip' ? `<label class="s4">NIP<input id="nip" value="${h(n.nip)}" ${kor ? 'readonly' : ''} inputmode="numeric"></label><div class="s4" style="align-self:end">${kor ? '' : '<button id="gus">Pobierz dane po NIP</button>'}</div>` : n.typ === 'brak' ? '<div class="s8"></div>' : `<label class="s4">Kod kraju<input id="kraj" maxlength="2" value="${h(n.kraj)}" ${kor ? 'readonly' : ''}></label><label class="s4">${n.typ === 'ue' ? 'Numer VAT UE bez kodu kraju' : 'Identyfikator podatkowy'}<input id="nr" value="${h(n.nr)}" ${kor ? 'readonly' : ''}></label>`}
<label class="s12">${n.typ === 'brak' ? 'Imię i nazwisko' : 'Nazwa'}<input id="nn" value="${h(n.nazwa)}"></label><label>Ulica i numer<input id="a1" value="${h(n.adres1)}"></label><label>Kod pocztowy i miejscowość<input id="a2" value="${h(n.adres2)}"></label></div>`;
      $('#nt').value = n.typ;
      $('#nt').onchange = (e) => { n.typ = e.target.value; zmiana(); nab(); };
      const p = { nn: 'nazwa', a1: 'adres1', a2: 'adres2', nip: 'nip', kraj: 'kraj', nr: 'nr' };
      for (const [i, k] of Object.entries(p)) if ($('#' + i)) $('#' + i).oninput = (e) => { n[k] = k === 'nip' ? e.target.value.replace(/\D/g, '') : k === 'kraj' || k === 'nr' ? e.target.value.toUpperCase().replace(/\s/g, '') : e.target.value; zmiana(); };
      if ($('#gus')) $('#gus').onclick = (e) => czyn(e.target, async () => { const d = await wolaj('poNip', n.nip); Object.assign(n, { nip: d.nip, nazwa: d.nazwa, adres1: d.adres1, adres2: d.adres2 }); zmiana(); nab(); info(d.statusVat ? 'Status VAT: ' + d.statusVat : 'Pobrano dane'); }, 'Szukam…');
    };
    nab();
    const suma = () => {
      const k = R.kwoty(f), r = $('#razem');
      $$('#poz .w').forEach((x, i) => { const w = R.wartosc(f.pozycje[i]); x.textContent = w == null ? '–' : R.ladnie(w); });
      r.innerHTML = (vat ? `<span>Netto</span><span>${zl(k.razem.netto)}</span><span>VAT</span><span>${zl(k.razem.vat)}</span>` : '') + `<span class="d">${kor ? (k.razem.brutto < 0 ? 'Do zwrotu' : 'Do dopłaty') : 'Do zapłaty'}</span><span class="d">${zl(kor ? Math.abs(k.razem.brutto) : k.razem.brutto)}</span>`;
      $('#zwb').hidden = !f.pozycje.concat(kor ? f.kor.przedPozycje : []).some((p) => p.stawka === 'zw');
      if ($('#mppu')) $('#mppu').hidden = f.mpp || k.razem.brutto <= 1500000;
    };
    const poz = () => {
      $('#poz').innerHTML = f.pozycje.map((p, i) => `<tr data-i="${i}"><td class="n"><input data-k="nazwa" list="nazwy" value="${h(p.nazwa)}" aria-label="Nazwa"></td><td class="j"><input data-k="jm" value="${h(p.jm)}" aria-label="Jednostka"></td><td><input data-k="ilosc" inputmode="decimal" value="${h(String(p.ilosc).replace('.', ','))}" aria-label="Ilość"></td><td><input data-k="cena" inputmode="decimal" value="${h(String(p.cena).replace('.', ','))}" aria-label="Cena"></td><td><select data-k="stawka" aria-label="Stawka VAT" ${vat ? '' : 'disabled'}>${R.KOLEJNOSC_KODOW.map((s) => `<option value="${s}" ${s === p.stawka ? 'selected' : ''}>${h(R.STAWKI[s].opis)}</option>`).join('')}</select></td><td class="kw w"></td><td><button class="cichy zly" data-usun aria-label="Usuń pozycję ${i + 1}" title="Usuń" style="padding:6px 10px">✕</button></td></tr>`).join('');
      $$('#poz [data-k]').forEach((x) => { x.oninput = () => { const p = f.pozycje[x.closest('tr').dataset.i]; p[x.dataset.k] = x.value; if (x.dataset.k === 'nazwa' && !kor) { const q = S.produkty.find((y) => y.nazwa === x.value); if (q) { p.jm = q.jm; if (q.ceny === f.ceny) p.cena = q.cena; if (vat) p.stawka = q.stawka; zmiana(); poz(); if (q.ceny !== f.ceny) info(`Cena tego produktu jest ${q.ceny}, a dokument ma ceny ${f.ceny}. Wpisz cenę.`); return; } } if (x.dataset.k === 'stawka' && x.value === 'np II' && $('#oo')) { f.odwrotne = $('#oo').checked = true; } zmiana(); suma(); }; });
      $$('#poz [data-usun]').forEach((x) => { x.onclick = () => { const i = +x.closest('tr').dataset.i; if (kor && i < f.kor.przedPozycje.length) f.pozycje[i].ilosc = '0'; else f.pozycje.splice(i, 1); zmiana(); poz(); }; });
      suma();
    };
    poz();
    $('#dodaj').onclick = () => { f.pozycje.push({ nazwa: '', jm: 'szt.', ilosc: '1', cena: '', stawka: vat ? '23' : 'zw' }); zmiana(); poz(); $('#poz tr:last-child input').focus(); };
    if ($('#zero')) $('#zero').onclick = () => { f.pozycje = f.kor.przedPozycje.map((p) => ({ ...p, ilosc: '0' })); zmiana(); poz(); };
    const wiaz = (i, fn, zd = 'oninput') => { const x = $('#' + i); if (x) x[zd] = () => { fn(x); zmiana(); }; };
    wiaz('numer', (x) => { f.numer = x.value; f.numerAuto = false; }); wiaz('ds', (x) => { f.dataSprzedazy = x.value; });
    wiaz('prz', (x) => { f.kor.przyczyna = x.value; }); if (kor) { $('#tk').value = f.kor.typ || ''; wiaz('tk', (x) => { f.kor.typ = x.value; }); } else { $('#ceny').value = f.ceny; wiaz('ceny', (x) => { f.ceny = x.value; suma(); }); }
    $('#forma').value = f.platnosc.forma; wiaz('forma', (x) => { f.platnosc.forma = x.value; }); wiaz('dni', (x) => { f.platnosc.dni = x.value.replace(/\D/g, ''); }); wiaz('rach', (x) => { f.platnosc.rachunek = x.value; });
    $('#zwt').value = f.zwolnienie.typ; wiaz('zwt', (x) => { f.zwolnienie.typ = x.value; }); wiaz('zwx', (x) => { f.zwolnienie.tekst = x.value; }); wiaz('uw', (x) => { f.uwagi = x.value; });
    for (const [i, k] of [['mpp', 'mpp'], ['mk', 'metodaKasowa'], ['oo', 'odwrotne']]) if ($('#' + i)) { $('#' + i).checked = !!f[k]; wiaz(i, (x) => { f[k] = x.checked; suma(); }, 'onchange'); }
    if ($('#opl')) { $('#opl').checked = !!f.platnosc.oplacona; wiaz('opl', (x) => { f.platnosc.oplacona = x.checked; }, 'onchange'); }
    if ($('#wybk')) $('#wybk').onchange = (e) => { const k = S.klienci.find((x) => x.id === e.target.value); if (!k) return; const { id, ...d } = k; Object.keys(n).forEach((q) => delete n[q]); Object.assign(n, d); zmiana(); nab(); };
    if (f.id) $('#usun').onclick = async () => { if (await potwierdz('Usunąć szkic?', 'Tego nie da się cofnąć.', 'Usuń szkic')) { await wolaj('usun', f.id); brudny = false; idz('faktury'); } };
    const zapisz = async () => { f.id = await wolaj('szkic', f); brudny = false; };
    $('#podgl').onclick = (e) => czyn(e.target, async () => { const t = await wolaj('podgladSzkicu', f); await dialog('<h2>Tak będzie wyglądać</h2><iframe sandbox="" title="Podgląd"></iframe><div class="rz"><button class="gl" data-zamknij>Zamknij</button></div>', { klasa: 'pod', start: (o) => { $('iframe', o).srcdoc = t; } }); });
    $('#zapisz').onclick = (e) => czyn(e.target, async () => { await zapisz(); info('Szkic zapisany'); await idz('faktury'); });
    $('#wystaw').onclick = async (e) => {
      const b = R.sprawdz({ ...f, data: S.dzis, sprzedawca: S.firma }, S.firma);
      if (b.length) return komunikat('Popraw przed wystawieniem', b.join('\n'));
      if (f.rodzaj !== 'PRO') { const k = R.kwoty(f).razem; if (!(await potwierdz('Wysłać do KSeF?', `${n.nazwa}\n${kor ? 'Zmiana kwoty' : 'Kwota'}: ${zl(k.brutto)}\n\nWysłanego dokumentu nie można zmienić ani usunąć, można go tylko skorygować.`, 'Wystaw i wyślij'))) return; }
      await czyn(e.target, async () => {
        await zapisz();
        const nowy = !S.klienci.some((k) => (n.typ === 'nip' ? k.nip === n.nip : k.nazwa === n.nazwa)); if (nowy && !kor) { const { id, ...d } = n; await wolaj('klientZapisz', d).catch(() => {}); }
        await wystaw(f.id, f.rodzaj);
      }, f.rodzaj === 'PRO' ? 'Wystawiam…' : 'Wysyłam do KSeF…');
    };
  },

  async podglad(id) {
    const f = S.faktury.find((x) => x.id === id), n = f.rodzaj === 'VAT' && zyje(f) ? naleznosc(f) : null, kor = S.faktury.filter((k) => k.rodzaj === 'KOR' && k.kor.doId === id), org = f.rodzaj === 'KOR' && S.faktury.find((x) => x.id === f.kor.doId);
    tresc.innerHTML = `<div class="gora"><button class="cichy" id="wroc">Wróć do listy</button><h1>${h(f.numer)}</h1>${status(f)}</div>
${f.status === 'offline' ? `<div class="pas ${f.doslacDo <= S.dzis ? 'zle' : ''}"><span>Wystawiona offline. Wyślij do KSeF najpóźniej ${h(f.doslacDo)}.</span></div>` : ''}${f.status === 'kolejka' ? `<div class="pas"><span>${f.niepewna ? 'Połączenie zerwało się w trakcie wysyłania. Wyślij ponownie: program sprawdzi, czy KSeF już ją ma, i nie zdubluje faktury.' : 'Faktura nie dotarła do KSeF, więc nie jest jeszcze wystawiona.'}</span></div>` : ''}${f.status === 'odrzucona' ? `<div class="pas zle"><span>KSeF odrzucił dokument: ${h(f.powod)}${f.offline ? ' Faktura została wydana offline, więc nie można zmienić jej treści. Skontaktuj się z księgowością.' : ''}</span></div>` : ''}
<div class="podglad"><iframe sandbox="" title="Podgląd dokumentu"></iframe><div class="bok"><div class="karta akcje">
${f.status === 'offline' || f.status === 'czeka' ? `<button class="gl" data-a="doslij">${f.status === 'czeka' ? 'Sprawdź w KSeF' : 'Wyślij do KSeF'}</button>` : ''}${f.status === 'kolejka' ? `<button class="gl" data-a="ponow">Wyślij ponownie</button>${f.niepewna ? '' : '<button data-a="offline">Wystaw offline</button><button data-a="cofnij">Wróć do edycji</button>'}` : ''}${f.status === 'odrzucona' && !f.offline ? '<button class="gl" data-a="edytuj">Popraw i wystaw ponownie</button><button class="zly" data-a="usun">Usuń</button>' : ''}
<button ${f.status === 'przyjeta' || f.status === 'wystawiona' ? 'class="gl"' : ''} data-a="pdf">Zapisz PDF</button><button data-a="drukuj">Drukuj</button>${f.rodzaj === 'VAT' && f.status === 'przyjeta' ? '<button data-a="korekta">Wystaw korektę</button>' : ''}${f.rodzaj === 'PRO' ? '<button data-a="zpro">Wystaw fakturę</button><button class="zly" data-a="usun">Usuń</button>' : ''}${f.rodzaj === 'VAT' ? '<button data-a="podobna">Wystaw podobną</button>' : ''}${f.rodzaj !== 'PRO' && zyje(f) ? '<button data-a="xml">Zapisz XML</button>' : ''}${f.ksef && f.ksef.upo ? '<button data-a="upo">Zapisz UPO</button>' : ''}</div>
${f.ksef ? `<div class="karta"><dl class="dane"><dt>Numer KSeF</dt><dd>${h(f.ksef.numer)}</dd></dl><button class="cichy" data-a="kopiuj" style="margin-top:6px">Kopiuj numer</button></div>` : ''}
${n ? `<div class="karta"><h2>Płatność</h2><dl class="dane"><dt>Należność${kor.length ? ' po korektach' : ''}</dt><dd>${zl(n.razem)}</dd><dt>${n.zostalo < 0 ? 'Do zwrotu' : 'Zostało do zapłaty'}</dt><dd><b>${zl(Math.abs(n.zostalo))}</b></dd>${f.platnosci.map((p, i) => `<dt>${p.kwota < 0 ? 'Zwrot' : 'Wpłata'} ${h(p.data)}</dt><dd class="rz">${zl(p.kwota)}<button class="cichy zly" data-wp="${i}" style="padding:2px 8px">Usuń</button></dd>`).join('')}</dl>${n.zostalo ? `<button data-a="wplata" style="margin-top:12px">${n.zostalo < 0 ? 'Dodaj zwrot' : 'Dodaj wpłatę'}</button>` : ''}</div>` : ''}
${kor.length || org ? `<div class="karta"><h2>Powiązane</h2>${(org ? [org] : kor).map((k) => `<button class="cichy" data-do="${k.id}">${h(k.status === 'szkic' ? 'Szkic korekty' : k.numer)}</button>`).join('')}</div>` : ''}</div></div>`;
    $('iframe').srcdoc = await wolaj('html', id);
    $('#wroc').onclick = () => idz('faktury');
    $$('[data-do]').forEach((b) => { b.onclick = () => { const x = S.faktury.find((q) => q.id === b.dataset.do); idz(x.status === 'szkic' ? 'edytor' : 'podglad', x.status === 'szkic' ? x : x.id); }; });
    $$('[data-wp]').forEach((b) => { b.onclick = async () => { if (await potwierdz('Usunąć ten wpis?', 'Kwota wróci do należności.', 'Usuń')) { await wolaj('wplataUsun', id, +b.dataset.wp); idz('podglad', id); } }; });
    const plik = (n2) => async () => { if (await wolaj(n2, id)) info('Zapisano'); };
    const A = {
      doslij: async () => { const w = await wolaj('doslij', id); await idz('podglad', id); wynik(w); }, ponow: () => wystaw(id, f.rodzaj), offline: () => wystawOffline(id), cofnij: async () => { await wolaj('cofnij', id); await odswiez(); await idz('edytor', S.faktury.find((x) => x.id === id)); },
      edytuj: () => idz('edytor', f), usun: async () => { if (await potwierdz('Usunąć dokument?', 'Tego nie da się cofnąć.', 'Usuń')) { await wolaj('usun', id); await idz('faktury'); } },
      pdf: plik('pdf'), xml: plik('xml'), upo: plik('upo'), drukuj: () => wolaj('drukuj', id), kopiuj: async () => { await navigator.clipboard.writeText(f.ksef.numer); info('Skopiowano numer KSeF'); },
      korekta: async () => idz('edytor', await wolaj('nowaKorekta', id)), zpro: async () => idz('edytor', await wolaj('nowa', 'VAT', id)), podobna: async () => idz('edytor', await wolaj('nowa', 'VAT', id)),
      wplata: async () => { const w = await dialog(`<form><h2>${n.zostalo < 0 ? 'Zwrot' : 'Wpłata'} do ${h(f.numer)}</h2><div class="siatka"><label>Kwota<input id="kw" inputmode="decimal" value="${R.ladnie(Math.abs(n.zostalo))}"></label><label>Data<input type="date" id="dt" value="${S.dzis}"></label></div><p class="blad"></p><div class="rz"><button type="button" data-zamknij>Anuluj</button><button class="gl">Zapisz</button></div></form>`, { start: (o, z) => { $('form', o).onsubmit = async (e) => { e.preventDefault(); try { await wolaj('wplata', id, (n.zostalo < 0 ? '-' : '') + $('#kw', o).value.trim(), $('#dt', o).value); z(true); } catch (x) { $('.blad', o).textContent = x.message; } }; } }); if (w) await idz('podglad', id); },
    };
    $$('[data-a]').forEach((b) => { b.onclick = () => czyn(b, A[b.dataset.a], { doslij: 'Łączę z KSeF…', ponow: 'Wysyłam…', pdf: 'Tworzę PDF…' }[b.dataset.a]); });
  },

  koszty() {
    const l = [...S.koszty].sort((a, b) => (a.data < b.data ? 1 : -1));
    tresc.innerHTML = `<div class="gora"><h1>Koszty</h1><button class="gl" id="pob">Pobierz z KSeF</button></div>${l.length ? `<div class="przew"><table><thead><tr><th>Numer</th><th>Data</th><th>Sprzedawca</th><th class="kw">Netto</th><th class="kw">VAT</th><th class="kw">Brutto</th><th>Płatność</th></tr></thead><tbody>${l.map((k) => { const w = k.waluta === 'PLN' ? 'zł' : k.waluta; return `<tr class="kl" tabindex="0" data-id="${k.id}"><td><b>${h(k.numer)}</b>${/^Kor/.test(k.rodzaj) ? '<small>Korekta</small>' : ''}</td><td>${h(k.data)}</td><td>${h(k.sprzedawca.nazwa)}<small>NIP ${h(k.sprzedawca.nip)}</small></td><td class="kw">${R.ladnie(k.netto)}</td><td class="kw">${R.ladnie(k.vat)}</td><td class="kw">${R.ladnie(k.brutto)} ${h(w)}</td><td><span class="st ${k.zaplacono ? 'ok' : ''}">${k.zaplacono ? 'Zapłacona' : 'Niezapłacona'}</span></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="przew pusto"><b>Nie ma jeszcze faktur kosztowych</b><p>Pobierz faktury, które dostawcy wystawili na Twój NIP.</p></div>'}`;
    $('#pob').onclick = (e) => czyn(e.target, async () => { const n = await wolaj('pobierzKoszty'); await idz('koszty'); info(n ? `Nowe faktury: ${n}` : 'Brak nowych faktur'); }, 'Pobieram…');
    $$('tr[data-id]').forEach((t) => { t.onclick = () => idz('koszt', t.dataset.id); t.onkeydown = (e) => { if (e.key === 'Enter') t.click(); }; });
  },
  async koszt(id) {
    const k = S.koszty.find((x) => x.id === id);
    tresc.innerHTML = `<div class="gora"><button class="cichy" id="wroc">Wróć do listy</button><h1>${h(k.numer)}</h1><span class="st ${k.zaplacono ? 'ok' : ''}">${k.zaplacono ? 'Zapłacona ' + h(k.zaplacono) : 'Niezapłacona'}</span></div><div class="podglad"><iframe sandbox="" title="Podgląd faktury"></iframe><div class="bok"><div class="karta akcje"><button class="gl" data-a="zap">${k.zaplacono ? 'Oznacz jako niezapłaconą' : 'Oznacz jako zapłaconą'}</button><button data-a="tyt">Kopiuj tytuł przelewu</button><button data-a="pdf">Zapisz PDF</button><button data-a="xml">Zapisz XML</button></div><div class="karta"><dl class="dane"><dt>Numer KSeF</dt><dd>${h(k.numerKsef)}</dd></dl></div></div></div>`;
    $('#wroc').onclick = () => idz('koszty');
    const A = { zap: async () => { await wolaj('kosztZaplacony', id, k.zaplacono ? null : S.dzis); await idz('koszt', id); }, tyt: async () => { await navigator.clipboard.writeText(`${k.numerKsef} ${k.numer}`); info('Skopiowano numer KSeF i numer faktury'); }, pdf: async () => { if (await wolaj('kosztPdf', id)) info('Zapisano'); }, xml: async () => { if (await wolaj('kosztXml', id)) info('Zapisano'); } };
    $$('[data-a]').forEach((b) => { b.onclick = () => czyn(b, A[b.dataset.a]); });
    try { $('iframe').srcdoc = await wolaj('kosztHtml', id); } catch (e) { await komunikat('Nie udało się pokazać faktury', e.message); }
  },

  klienci() {
    const l = [...S.klienci].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
    tresc.innerHTML = `<div class="gora"><h1>Klienci</h1><button class="gl" id="nowy">Nowy klient</button></div>${l.length ? `<div class="przew"><table><thead><tr><th>Nazwa</th><th>Identyfikator</th><th>Adres</th><th>Kontakt</th></tr></thead><tbody>${l.map((k) => `<tr class="kl" tabindex="0" data-id="${k.id}"><td><b>${h(k.nazwa)}</b></td><td>${h(k.typ === 'nip' ? k.nip : k.typ === 'brak' ? 'osoba prywatna' : (k.kraj || '') + ' ' + k.nr)}</td><td>${h([k.adres1, k.adres2].filter(Boolean).join(', '))}</td><td>${h([k.email, k.telefon].filter(Boolean).join(', '))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="przew pusto"><b>Lista klientów jest pusta</b><p>Nabywcy z wystawionych faktur dodają się tu sami.</p></div>'}`;
    const edycja = async (k) => {
      const d = { typ: 'nip', ...k };
      const w = await dialog('<form><h2></h2><div class="siatka" id="kp"></div><p class="blad"></p><div class="rz"></div></form>', { start: (o, z) => {
        $('h2', o).textContent = k ? 'Klient' : 'Nowy klient';
        $('.rz', o).innerHTML = `${k ? '<button type="button" class="zly" id="ku" style="margin-right:auto">Usuń</button>' : ''}<button type="button" id="ka">Anuluj</button><button class="gl">Zapisz</button>`;
        const pole = (i, t, s = '') => `<label class="${s}">${t}<input data-p="${i}" value="${h(d[i])}"></label>`;
        const rys = () => {
          $('#kp', o).innerHTML = `<label class="s12">Rodzaj<select id="kt"><option value="nip">Firma z NIP</option><option value="brak">Osoba prywatna</option><option value="ue">Firma z UE</option><option value="inny">Firma spoza UE</option></select></label>${d.typ === 'nip' ? pole('nip', 'NIP') + '<div style="align-self:end"><button type="button" id="kg">Pobierz dane po NIP</button></div>' : d.typ === 'brak' ? '' : pole('kraj', 'Kod kraju') + pole('nr', d.typ === 'ue' ? 'Numer VAT UE bez kodu kraju' : 'Identyfikator podatkowy')}${pole('nazwa', d.typ === 'brak' ? 'Imię i nazwisko' : 'Nazwa', 's12')}${pole('adres1', 'Ulica i numer')}${pole('adres2', 'Kod pocztowy i miejscowość')}${pole('email', 'E-mail')}${pole('telefon', 'Telefon')}`;
          $('#kt', o).value = d.typ; $('#kt', o).onchange = (e) => { d.typ = e.target.value; rys(); };
          $$('[data-p]', o).forEach((x) => { x.oninput = () => { d[x.dataset.p] = x.dataset.p === 'nip' ? x.value.replace(/\D/g, '') : ['kraj', 'nr'].includes(x.dataset.p) ? x.value.toUpperCase().replace(/\s/g, '') : x.value; }; });
          if ($('#kg', o)) $('#kg', o).onclick = async (e) => { e.target.disabled = true; try { const { statusVat, ...q } = await wolaj('poNip', d.nip); Object.assign(d, q); rys(); } catch (x) { $('.blad', o).textContent = x.message; e.target.disabled = false; } };
        };
        rys(); $('#ka', o).onclick = () => o.close(); if (k) $('#ku', o).onclick = async () => { await wolaj('klientUsun', k.id); z('usun'); };
        $('form', o).onsubmit = async (e) => { e.preventDefault(); try { await wolaj('klientZapisz', d); z(true); } catch (x) { $('.blad', o).textContent = x.message; } };
      } });
      if (w) { await idz('klienci'); info(w === 'usun' ? 'Klient usunięty' : 'Klient zapisany'); }
    };
    $('#nowy').onclick = () => edycja(null);
    $$('tr[data-id]').forEach((t) => { t.onclick = () => edycja(S.klienci.find((k) => k.id === t.dataset.id)); t.onkeydown = (e) => { if (e.key === 'Enter') t.click(); }; });
  },

  produkty() {
    const l = [...S.produkty].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
    tresc.innerHTML = `<div class="gora"><h1>Produkty i usługi</h1><button class="gl" id="nowy">Nowy produkt</button></div>${l.length ? `<div class="przew"><table><thead><tr><th>Nazwa</th><th>J.m.</th><th class="kw">Cena</th><th>VAT</th></tr></thead><tbody>${l.map((p) => `<tr class="kl" tabindex="0" data-id="${p.id}"><td><b>${h(p.nazwa)}</b></td><td>${h(p.jm)}</td><td class="kw">${h(String(p.cena).replace('.', ','))} zł ${p.ceny}</td><td>${h(R.STAWKI[p.stawka].opis)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="przew pusto"><b>Lista jest pusta</b><p>Dodaj to, co często sprzedajesz. Na fakturze wystarczy wybrać nazwę, a cena i VAT wpiszą się same.</p></div>'}`;
    const edycja = async (k) => {
      const d = k || { nazwa: '', jm: 'szt.', cena: '', stawka: S.firma.vat ? '23' : 'zw', ceny: 'netto' };
      const w = await dialog(`<form><h2>${k ? 'Produkt' : 'Nowy produkt'}</h2><div class="siatka"><label class="s12">Nazwa<input id="pn" value="${h(d.nazwa)}"></label><label class="s4">Jednostka<input id="pj" value="${h(d.jm)}"></label><label class="s4">Cena<input id="pc" inputmode="decimal" value="${h(String(d.cena).replace('.', ','))}"></label><label class="s4">Rodzaj ceny<select id="pr"><option value="netto">Netto</option><option value="brutto">Brutto</option></select></label><label class="s12">Stawka VAT<select id="pv">${R.KOLEJNOSC_KODOW.map((s) => `<option value="${s}">${h(R.STAWKI[s].opis)}</option>`).join('')}</select></label></div><p class="blad"></p><div class="rz">${k ? '<button type="button" class="zly" id="pu" style="margin-right:auto">Usuń</button>' : ''}<button type="button" data-zamknij>Anuluj</button><button class="gl">Zapisz</button></div></form>`, { start: (o, z) => {
        $('#pv', o).value = d.stawka; $('#pr', o).value = d.ceny; if (k) $('#pu', o).onclick = async () => { await wolaj('produktUsun', k.id); z(true); };
        $('form', o).onsubmit = async (e) => { e.preventDefault(); try { await wolaj('produktZapisz', { id: d.id, nazwa: $('#pn', o).value, jm: $('#pj', o).value, cena: $('#pc', o).value, ceny: $('#pr', o).value, stawka: $('#pv', o).value }); z(true); } catch (x) { $('.blad', o).textContent = x.message; } };
      } });
      if (w) await idz('produkty');
    };
    $('#nowy').onclick = () => edycja(null); $$('tr[data-id]').forEach((t) => { t.onclick = () => edycja(S.produkty.find((p) => p.id === t.dataset.id)); t.onkeydown = (e) => { if (e.key === 'Enter') t.click(); }; });
  },
  async raport(mies = S.dzis.slice(0, 7)) {
    const r = await wolaj('raport', mies), kafel = (t, g, m) => `<div class="karta"><dl><dt>${t}</dt><dd>${zl(g)}</dd></dl><small>${m}</small></div>`;
    tresc.innerHTML = `<div class="gora"><h1>Raport miesiąca</h1><input type="month" id="mies" value="${mies}" max="${S.dzis.slice(0, 7)}" style="width:auto" aria-label="Miesiąc"><button class="gl" id="eks">Pliki dla księgowej</button></div>
<div class="kafle">${kafel('Sprzedaż netto', r.sprzedaz.netto, `Dokumenty: ${r.sprzedaz.ile}, brutto ${zl(r.sprzedaz.brutto)}`)}${kafel('Koszty netto', r.koszty.netto, `Faktury: ${r.koszty.ile}, brutto ${zl(r.koszty.brutto)}${r.koszty.inneWaluty ? `. W innej walucie, nieliczone: ${r.koszty.inneWaluty}` : ''}`)}${kafel('VAT ze sprzedaży', r.sprzedaz.vat, `VAT z faktur kosztowych: ${zl(r.koszty.vat)}`)}</div>
${r.stawki.length ? `<div class="przew"><table><thead><tr><th>Stawka</th><th class="kw">Netto</th><th class="kw">VAT</th><th class="kw">Brutto</th></tr></thead><tbody>${r.stawki.map((s) => `<tr><td>${h(R.STAWKI[s.stawka].opis)}</td><td class="kw">${zl(s.netto)}</td><td class="kw">${zl(s.vat)}</td><td class="kw">${zl(s.brutto)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="przew pusto"><b>Brak sprzedaży w tym miesiącu</b></div>'}<p class="kom" style="margin-top:14px">Zestawienie według daty wystawienia. To nie jest rozliczenie podatku, bo nie wiadomo, które koszty można odliczyć.</p>`;
    $('#mies').onchange = (e) => { if (e.target.value) idz('raport', e.target.value); };
    $('#eks').onclick = (e) => czyn(e.target, async () => { const w = await wolaj('eksport', mies); if (!w) return; info(`Zapisano pliki: ${w.ile}`); if (w.brakXml.length) await komunikat('Część plików XML się nie pobrała', 'Zestawienia CSV są kompletne. Brakuje XML faktur kosztowych:\n' + w.brakXml.join('\n')); }, 'Zapisuję…');
  },

  ustawienia() {
    const f = S.firma, c = S.certyfikaty, pole = (i, t, s = '') => `<label class="${s}">${t}<input data-p="${i}" value="${h(f[i])}"></label>`;
    const cert = (r, t, op) => `<div class="karta"><div class="gora" style="margin:0 0 8px"><h2 style="margin:0 auto 0 0">${t}</h2>${c[r] ? `<span class="st ${new Date(c[r].wazny) < new Date() ? 'zle' : 'ok'}">Ważny do ${h(c[r].wazny.slice(0, 10))}</span>` : '<span class="st">Brak</span>'}</div><p class="kom">${c[r] ? h(c[r].nazwa) + (c[r].testowy ? ' (własny, tylko do prób)' : '') : op}</p><button data-c="${r}">${c[r] ? 'Zmień certyfikat' : 'Dodaj certyfikat'}</button></div>`;
    tresc.innerHTML = `<div class="gora"><h1>Ustawienia</h1></div><form class="karta" id="firma"><h2>Moja firma</h2><div class="siatka">${pole('nip', 'NIP', 's4')}${pole('nazwa', 'Nazwa', 's8')}${pole('adres1', 'Ulica i numer')}${pole('adres2', 'Kod pocztowy i miejscowość')}${pole('email', 'E-mail', 's4')}${pole('telefon', 'Telefon', 's4')}${pole('miejsce', 'Miejsce wystawienia', 's4')}${pole('rachunek', 'Rachunek bankowy', 's8')}${pole('bank', 'Bank', 's4')}
<label class="s12">Podatek VAT<select data-p="vat"><option value="1">Czynny podatnik VAT</option><option value="0">Zwolniony z VAT</option></select></label><label class="s12" id="fz">Podstawa zwolnienia<input data-p="zwTekst" value="${h(f.zwTekst)}"></label>${pole('wzorFV', 'Numer faktury', 's4')}${pole('wzorKOR', 'Numer korekty', 's4')}${pole('wzorPRO', 'Numer pro formy', 's4')}<p class="kom s12">We wzorze numeru: {nr} to kolejny numer, {MM} miesiąc, {RRRR} rok.</p></div><button class="gl">Zapisz dane firmy</button></form>
<div class="karta"><h2>Połączenie z testowym KSeF</h2><p class="kom">${c.logowanie ? 'Sprawdź, czy KSeF przyjmuje Twój certyfikat.' : 'Najszybciej: utwórz certyfikat do prób. Przyjmuje go tylko testowy KSeF.'}</p><div class="rz"><button id="ct" ${c.logowanie ? '' : 'class="gl"'}>Utwórz certyfikat do prób</button><button id="pol" ${c.logowanie ? 'class="gl"' : 'disabled'}>Sprawdź połączenie</button></div></div>
${cert('logowanie', 'Certyfikat do logowania', 'Certyfikat KSeF typu „uwierzytelnianie”. Pobierzesz go w Aplikacji Podatnika KSeF.')}${cert('offline', 'Certyfikat offline', 'Potrzebny tylko do wystawiania faktur bez internetu. Pobierzesz go w Aplikacji Podatnika KSeF.')}
<div class="karta"><h2>Dane programu</h2><p class="kom">Wszystko leży na tym komputerze. Program łączy się tylko z KSeF i z wykazem podatników VAT.</p><button id="fol">Otwórz folder z danymi</button></div>`;
    const v = $('[data-p=vat]'); v.value = f.vat ? '1' : '0'; const pz = () => { $('#fz').hidden = v.value === '1'; }; v.onchange = pz; pz();
    $('#firma').oninput = () => { brudny = true; };
    const zapisz = async () => { const d = Object.fromEntries($$('#firma [data-p]').map((x) => [x.dataset.p, x.value.trim()])); d.vat = d.vat === '1'; await wolaj('firma', d); brudny = false; };
    $('#firma').onsubmit = (e) => { e.preventDefault(); czyn(e.submitter, async () => { await zapisz(); await idz('ustawienia'); info('Dane firmy zapisane'); }); };
    $('#ct').onclick = (e) => czyn(e.target, async () => { if (brudny) await zapisz(); if ((c.logowanie || c.offline) && !(await potwierdz('Zastąpić certyfikaty?', 'Obecne certyfikaty zostaną zastąpione certyfikatem do prób.', 'Zastąp'))) return; await wolaj('certyfikatTestowy'); await idz('ustawienia'); info('Certyfikat do prób gotowy'); });
    $('#pol').onclick = (e) => czyn(e.target, async () => info(await wolaj('sprawdzPolaczenie')), 'Łączę…'); $('#fol').onclick = () => wolaj('folder');
    $$('[data-c]').forEach((b) => { b.onclick = async () => {
      const r = b.dataset.c, w = await dialog(`<form><h2>${r === 'offline' ? 'Certyfikat offline' : 'Certyfikat do logowania'}</h2><div style="display:grid;gap:12px"><div class="rz" style="margin:0;justify-content:flex-start"><button type="button" data-pl="cert">Wybierz certyfikat (.crt)</button><span></span></div><div class="rz" style="margin:0;justify-content:flex-start"><button type="button" data-pl="klucz">Wybierz klucz (.key)</button><span></span></div><label>Hasło do klucza<input type="password" id="ch"></label></div><p class="blad"></p><div class="rz"><button type="button" data-zamknij>Anuluj</button><button class="gl">Dodaj</button></div></form>`, { start: (o, z) => {
        $$('[data-pl]', o).forEach((x) => { x.onclick = async () => { try { const n = await wolaj('wybierzPlik', r, x.dataset.pl); if (n) x.nextElementSibling.textContent = n; } catch (e) { $('.blad', o).textContent = e.message; } }; });
        $('form', o).onsubmit = async (e) => { e.preventDefault(); try { await wolaj('dodajCertyfikat', r, $('#ch', o).value); z(true); } catch (x) { $('.blad', o).textContent = x.message; } };
      } });
      if (w) { await idz('ustawienia'); info('Certyfikat dodany'); }
    }; });
  },
};
function wynik(w) {
  if (w.stan === 'przyjeta') info('KSeF przyjął dokument'); else if (w.stan === 'wystawiona') info('Pro forma wystawiona');
  else if (w.stan === 'odrzucona') komunikat('KSeF odrzucił dokument', w.powod); else if (w.stan === 'czeka') komunikat('KSeF jeszcze sprawdza dokument', 'Dokument został wysłany. Za chwilę kliknij „Sprawdź w KSeF”.');
}
async function wystaw(id, rodzaj) {
  try { const w = await wolaj('wystaw', id, 'online'); await idz('podglad', id); wynik(w); } catch (e) {
    await odswiez(); const f = S.faktury.find((x) => x.id === id);
    if (f && f.status === 'kolejka') { await idz('podglad', id); if (!f.niepewna && S.certyfikaty.offline && /Brak połączenia|awarię/.test(e.message)) { if (await potwierdz('Nie ma połączenia z KSeF', 'Możesz wystawić fakturę offline i dać ją klientowi od razu. Trzeba ją potem wysłać do KSeF najpóźniej następnego dnia roboczego.', 'Wystaw offline')) await wystawOffline(id); return; } }
    throw e;
  }
}
async function wystawOffline(id) { const w = await wolaj('wystaw', id, 'offline'); await idz('podglad', id); info('Wystawiona offline. Wyślij do ' + w.doslacDo); }

// motyw i język: wspólne okno ustawień Paker (koło zębate w rogu); dane firmy i certyfikaty są w widoku „Ustawienia”
window.PakerMoreSettings = () => idz('ustawienia');
$$('nav>button').forEach((b) => { b.onclick = () => idz(b.dataset.w); });
window.onbeforeunload = (e) => { if (brudny) e.preventDefault(); };
wolaj('wersja').then((v) => { $('#wersja').textContent = 'Wersja ' + v; });
/* Nowe faktury kosztowe: sprawdzenie po starcie i co godzinę, dopóki program jest otwarty. */
let nowe = 0;
const licznik = () => { $('#nowe').hidden = !nowe; $('#nowe').textContent = nowe; };
async function sprawdzKoszty() {
  if (!S || !S.firma.nip || !S.certyfikaty.logowanie) return;
  const o = await window.paker.wolaj('pobierzKoszty'); // błędy i brak hasła pomijamy: to działanie w tle
  if (o.blad || !o.ok) return;
  await odswiez(); nowe += o.ok; licznik();
  const l = S.koszty.slice(-o.ok), opis = l.slice(0, 3).map((k) => `${k.sprzedawca.nazwa}: ${R.ladnie(k.brutto)} ${k.waluta === 'PLN' ? 'zł' : k.waluta}`).join('\n');
  if (!(await wolaj('powiadom', o.ok, opis).catch(() => true))) info(`Nowe faktury kosztowe: ${o.ok}`);
  if (widok === 'koszty') { nowe = 0; licznik(); await WIDOKI.koszty(); }
}
setInterval(sprawdzKoszty, 3600e3); setTimeout(sprawdzKoszty, 3000);
/* Aktualizacja otwartego programu: co zapamiętać (null = teraz nie można zamknąć) i jak do tego wrócić. */
window.pakerZapiszPrace = () => {
  if (okno.open || zajete || !S || (widok === 'edytor' && !zywy)) return null;
  return { widok, arg: widok === 'edytor' ? zywy : argi[0], brudny, szuk, filtr, firma: widok === 'ustawienia' && brudny ? Object.fromEntries($$('#firma [data-p]').map((x) => [x.dataset.p, x.value])) : null };
};
async function wznow(k) {
  szuk = k.szuk || ''; filtr = k.filtr || '';
  const jest = { podglad: () => S.faktury.some((f) => f.id === k.arg), koszt: () => S.koszty.some((x) => x.id === k.arg), edytor: () => !!k.arg }[k.widok];
  if (!WIDOKI[k.widok] || (jest && !jest())) await idz('faktury'); else await idz(k.widok, ...(k.arg == null ? [] : [k.arg]));
  if (k.widok === 'ustawienia' && k.firma) { $$('#firma [data-p]').forEach((x) => { if (k.firma[x.dataset.p] != null) x.value = k.firma[x.dataset.p]; }); $('[data-p=vat]').onchange(); }
  brudny = !!k.brudny; await wolaj('wznowione');
}
idz('faktury').then(async () => { const k = await wolaj('wznow'); if (k) await wznow(k); else if (!S.firma.nip) await idz('ustawienia'); });
