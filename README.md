# Faktury by Paker

[English](README.en.md)

Faktury, klienci i KSeF. Windows i Linux (Electron), licencja MIT.

- faktury, korekty, pro formy, wpłaty, PDF z kodami QR
- wysyłka do KSeF (FA(3), certyfikat KSeF, sesja interaktywna, UPO), offline24, pobieranie faktur kosztowych
- produkty i usługi, podgląd przed wystawieniem, raport miesiąca, pliki CSV i XML dla księgowej
- powiadomienia o nowych fakturach kosztowych (gdy program jest otwarty)
- dane tylko na komputerze użytkownika

**Wersja 0.2.0 łączy się wyłącznie ze środowiskiem testowym KSeF.** Przed odblokowaniem produkcji (`lib/ksef.js`, `SRODOWISKA.prod.czynne`, oraz `main.js`) trzeba przejść próby na TEST i DEMO.

Nieobsługiwane: waluty inne niż PLN, zaliczki, marża, samofakturowanie, JST i grupy VAT, załączniki, korekta techniczna.

```
npm install
npm start          # uruchomienie
npm test           # testy z lokalnym zamiennikiem KSeF
npm run dist:win   # potem: cd installer && makensis -DVERSION=0.2.0 -DSRCDIR=../dist/win-unpacked faktury.nsi
npm run dist       # AppImage
```
