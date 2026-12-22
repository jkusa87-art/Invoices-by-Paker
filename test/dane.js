exports.firma = { nip: '5265877635', nazwa: 'Serwis „Test” & Syn', adres1: 'ul. Próbna 1/2', adres2: '00-001 Warszawa', email: 'a@b.pl', telefon: '600100200', vat: true };
exports.faktura = (x = {}) => ({ rodzaj: 'VAT', numer: 'FV/1/12/2026', data: '2026-12-21', dataSprzedazy: '2026-12-20', miejsce: 'Warszawa', sprzedawca: exports.firma, ceny: 'netto',
  nabywca: { typ: 'nip', nip: '1111111111', nazwa: 'Klient <Sp. z o.o.>', adres1: 'ul. Długa 5', adres2: '30-001 Kraków' },
  pozycje: [{ nazwa: 'Naprawa laptopa', jm: 'szt.', ilosc: '1', cena: '199,99', stawka: '23' }, { nazwa: 'Książka', jm: 'szt.', ilosc: '3', cena: '10.333', stawka: '5' }],
  platnosc: { forma: '6', termin: '2027-01-04', rachunek: '61 1090 1014 0000 0712 1981 2874', bank: 'Bank' }, uwagi: 'Dziękujemy', platnosci: [], ...x });
