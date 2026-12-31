; Instalator „Faktury by Paker” – NSIS 3, kodowanie UTF-8
Unicode true
ManifestDPIAware true
!define APPNAME "Faktury by Paker"
!define EXE "Faktury by Paker.exe"
!ifndef VERSION
  !define VERSION "0.2.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "dist\win-unpacked"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PakerFaktury"

Name "${APPNAME}"
OutFile "Faktury-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\Faktury by Paker"
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${APPNAME} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 pakersoft.com – licencja MIT"
VIAddVersionKey "CompanyName" "Paker"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "skroty.nsh"
!include "wznowienie.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKLM"
!define MUI_LANGDLL_REGISTRY_KEY "Software\Paker\Faktury"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME)"
!define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"

!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeAnimShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomeAnimLeave
!insertmacro MUI_PAGE_WELCOME
Page custom LangPageShow LangPageLeave

; ───── animowany ekran powitalny (4 klatki, kolejność tam i z powrotem) ─────
Var AnimIdx
Var AnimImg
Function WelcomeAnimShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wa1.bmp" "welcome-1.bmp"
  File "/oname=$PLUGINSDIR\wa2.bmp" "welcome-2.bmp"
  File "/oname=$PLUGINSDIR\wa3.bmp" "welcome-3.bmp"
  File "/oname=$PLUGINSDIR\wa4.bmp" "welcome-4.bmp"
  StrCpy $AnimIdx 0
  StrCpy $AnimImg ""
  ${NSD_CreateTimer} WelcomeAnimTick 200
FunctionEnd
Function WelcomeAnimTick
  Push $0
  IntOp $AnimIdx $AnimIdx + 1
  ${If} $AnimIdx >= 6
    StrCpy $AnimIdx 0
  ${EndIf}
  ${If} $AnimIdx > 3
    IntOp $0 7 - $AnimIdx
  ${Else}
    IntOp $0 $AnimIdx + 1
  ${EndIf}
  ${If} $AnimImg != ""
    ${NSD_FreeImage} $AnimImg
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.WelcomePage.Image "$PLUGINSDIR\wa$0.bmp" $AnimImg
  Pop $0
FunctionEnd
Function WelcomeAnimLeave
  ${NSD_KillTimer} WelcomeAnimTick
FunctionEnd

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "$(T_FINISH)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunAsUser
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishImgShow
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Polish"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Italian"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Dutch"
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "Slovak"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "langpage.nsh"
!insertmacro MUI_RESERVEFILE_LANGDLL

LangString T_WELCOME ${LANG_POLISH} "Faktury by Paker"
LangString T_WELCOME ${LANG_ENGLISH} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_POLISH} "Faktury, klienci i KSeF w jednym programie. Wersja testowa: dokumenty idą do testowego KSeF i nie mają skutków prawnych.$\r$\n$\r$\nKliknij Dalej, aby kontynuować."
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "Invoices, customers and the Polish KSeF system. Test version: documents go to the KSeF test environment and have no legal effect.$\r$\n$\r$\nClick Next to continue."
LangString T_FINISH ${LANG_POLISH} "Gotowe"
LangString T_FINISH ${LANG_ENGLISH} "Done"
LangString T_FINISH_TEXT ${LANG_POLISH} "Program jest zainstalowany.$\r$\n$\r$\nDane zostają na tym komputerze. Program łączy się tylko z KSeF i z wykazem podatników VAT."
LangString T_FINISH_TEXT ${LANG_ENGLISH} "The program is installed.$\r$\n$\r$\nYour data stays on this computer. The program connects only to KSeF and the Polish VAT register."
LangString T_RUN ${LANG_POLISH} "Uruchom Faktury by Paker"
LangString T_RUN ${LANG_ENGLISH} "Run Faktury by Paker"
LangString M_X64 ${LANG_POLISH} "Ten program wymaga 64-bitowego Windows 10 lub 11."
LangString M_X64 ${LANG_ENGLISH} "This program requires 64-bit Windows 10 or 11."
LangString M_SHORTCUT ${LANG_POLISH} "Faktury, klienci i KSeF"
LangString M_SHORTCUT ${LANG_ENGLISH} "Invoices, customers and KSeF"
LangString T_WELCOME ${LANG_GERMAN} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_GERMAN} "Rechnungen, Kunden und das polnische System KSeF. Testversion ohne Rechtswirkung.$\r$\n$\r$\nKlicken Sie auf Weiter."
LangString T_FINISH ${LANG_GERMAN} "Fertig"
LangString T_FINISH_TEXT ${LANG_GERMAN} "Das Programm wurde installiert. Ihre Daten bleiben auf diesem Computer."
LangString T_RUN ${LANG_GERMAN} "Faktury by Paker starten"
LangString M_X64 ${LANG_GERMAN} "Dieses Programm benötigt Windows 10 oder 11 (64 Bit)."
LangString M_SHORTCUT ${LANG_GERMAN} "Rechnungen, Kunden und KSeF"
LangString T_WELCOME ${LANG_FRENCH} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_FRENCH} "Factures, clients et système polonais KSeF. Version de test sans effet juridique.$\r$\n$\r$\nCliquez sur Suivant pour continuer."
LangString T_FINISH ${LANG_FRENCH} "Terminé"
LangString T_FINISH_TEXT ${LANG_FRENCH} "Le programme est installé. Vos données restent sur cet ordinateur."
LangString T_RUN ${LANG_FRENCH} "Lancer Faktury by Paker"
LangString M_X64 ${LANG_FRENCH} "Ce programme nécessite Windows 10 ou 11 en 64 bits."
LangString M_SHORTCUT ${LANG_FRENCH} "Factures, clients et KSeF"
LangString T_WELCOME ${LANG_SPANISH} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_SPANISH} "Facturas, clientes y el sistema polaco KSeF. Versión de prueba sin efectos legales.$\r$\n$\r$\nHaz clic en Siguiente para continuar."
LangString T_FINISH ${LANG_SPANISH} "Listo"
LangString T_FINISH_TEXT ${LANG_SPANISH} "El programa está instalado. Tus datos permanecen en este equipo."
LangString T_RUN ${LANG_SPANISH} "Ejecutar Faktury by Paker"
LangString M_X64 ${LANG_SPANISH} "Este programa requiere Windows 10 u 11 de 64 bits."
LangString M_SHORTCUT ${LANG_SPANISH} "Facturas, clientes y KSeF"
LangString T_WELCOME ${LANG_ITALIAN} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_ITALIAN} "Fatture, clienti e il sistema polacco KSeF. Versione di prova senza effetti legali.$\r$\n$\r$\nFai clic su Avanti per continuare."
LangString T_FINISH ${LANG_ITALIAN} "Fine"
LangString T_FINISH_TEXT ${LANG_ITALIAN} "Il programma è installato. I dati restano su questo computer."
LangString T_RUN ${LANG_ITALIAN} "Avvia Faktury by Paker"
LangString M_X64 ${LANG_ITALIAN} "Questo programma richiede Windows 10 o 11 a 64 bit."
LangString M_SHORTCUT ${LANG_ITALIAN} "Fatture, clienti e KSeF"
LangString T_WELCOME ${LANG_PORTUGUESEBR} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_PORTUGUESEBR} "Faturas, clientes e o sistema polonês KSeF. Versão de teste sem efeitos legais.$\r$\n$\r$\nClique em Avançar para continuar."
LangString T_FINISH ${LANG_PORTUGUESEBR} "Concluído"
LangString T_FINISH_TEXT ${LANG_PORTUGUESEBR} "O programa foi instalado. Seus dados ficam neste computador."
LangString T_RUN ${LANG_PORTUGUESEBR} "Executar Faktury by Paker"
LangString M_X64 ${LANG_PORTUGUESEBR} "Este programa requer Windows 10 ou 11 de 64 bits."
LangString M_SHORTCUT ${LANG_PORTUGUESEBR} "Faturas, clientes e KSeF"
LangString T_WELCOME ${LANG_DUTCH} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_DUTCH} "Facturen, klanten en het Poolse systeem KSeF. Testversie zonder rechtsgevolgen.$\r$\n$\r$\nKlik op Volgende om door te gaan."
LangString T_FINISH ${LANG_DUTCH} "Klaar"
LangString T_FINISH_TEXT ${LANG_DUTCH} "Het programma is geïnstalleerd. Je gegevens blijven op deze computer."
LangString T_RUN ${LANG_DUTCH} "Faktury by Paker starten"
LangString M_X64 ${LANG_DUTCH} "Dit programma vereist 64-bits Windows 10 of 11."
LangString M_SHORTCUT ${LANG_DUTCH} "Facturen, klanten en KSeF"
LangString T_WELCOME ${LANG_CZECH} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_CZECH} "Faktury, zákazníci a polský systém KSeF. Testovací verze bez právních účinků.$\r$\n$\r$\nPokračujte tlačítkem Další."
LangString T_FINISH ${LANG_CZECH} "Hotovo"
LangString T_FINISH_TEXT ${LANG_CZECH} "Program je nainstalován. Data zůstávají v tomto počítači."
LangString T_RUN ${LANG_CZECH} "Spustit Faktury by Paker"
LangString M_X64 ${LANG_CZECH} "Tento program vyžaduje 64bitový Windows 10 nebo 11."
LangString M_SHORTCUT ${LANG_CZECH} "Faktury, zákazníci a KSeF"
LangString T_WELCOME ${LANG_SLOVAK} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_SLOVAK} "Faktúry, zákazníci a poľský systém KSeF. Testovacia verzia bez právnych účinkov.$\r$\n$\r$\nPokračujte tlačidlom Ďalej."
LangString T_FINISH ${LANG_SLOVAK} "Hotovo"
LangString T_FINISH_TEXT ${LANG_SLOVAK} "Program je nainštalovaný. Údaje zostávajú v tomto počítači."
LangString T_RUN ${LANG_SLOVAK} "Spustiť Faktury by Paker"
LangString M_X64 ${LANG_SLOVAK} "Tento program vyžaduje 64-bitový Windows 10 alebo 11."
LangString M_SHORTCUT ${LANG_SLOVAK} "Faktúry, zákazníci a KSeF"
LangString T_WELCOME ${LANG_UKRAINIAN} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_UKRAINIAN} "Рахунки-фактури, клієнти та польська система KSeF. Тестова версія без правових наслідків.$\r$\n$\r$\nНатисніть «Далі», щоб продовжити."
LangString T_FINISH ${LANG_UKRAINIAN} "Готово"
LangString T_FINISH_TEXT ${LANG_UKRAINIAN} "Програму встановлено. Дані залишаються на цьому комп’ютері."
LangString T_RUN ${LANG_UKRAINIAN} "Запустити Faktury by Paker"
LangString M_X64 ${LANG_UKRAINIAN} "Для програми потрібна 64-бітна Windows 10 або 11."
LangString M_SHORTCUT ${LANG_UKRAINIAN} "Рахунки, клієнти та KSeF"
LangString T_WELCOME ${LANG_RUSSIAN} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_RUSSIAN} "Счета-фактуры, клиенты и польская система KSeF. Тестовая версия без правовых последствий.$\r$\n$\r$\nНажмите «Далее», чтобы продолжить."
LangString T_FINISH ${LANG_RUSSIAN} "Готово"
LangString T_FINISH_TEXT ${LANG_RUSSIAN} "Программа установлена. Данные остаются на этом компьютере."
LangString T_RUN ${LANG_RUSSIAN} "Запустить Faktury by Paker"
LangString M_X64 ${LANG_RUSSIAN} "Для программы нужна 64-разрядная Windows 10 или 11."
LangString M_SHORTCUT ${LANG_RUSSIAN} "Счета, клиенты и KSeF"
LangString T_WELCOME ${LANG_TURKISH} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_TURKISH} "Faturalar, müşteriler ve Polonya KSeF sistemi. Hukuki etkisi olmayan test sürümü.$\r$\n$\r$\nDevam etmek için İleri’ye tıklayın."
LangString T_FINISH ${LANG_TURKISH} "Bitti"
LangString T_FINISH_TEXT ${LANG_TURKISH} "Program kuruldu. Verileriniz bu bilgisayarda kalır."
LangString T_RUN ${LANG_TURKISH} "Faktury by Paker uygulamasını çalıştır"
LangString M_X64 ${LANG_TURKISH} "Bu program 64 bit Windows 10 veya 11 gerektirir."
LangString M_SHORTCUT ${LANG_TURKISH} "Faturalar, müşteriler ve KSeF"
LangString T_WELCOME ${LANG_SIMPCHINESE} "Faktury by Paker"
LangString T_WELCOME_TEXT ${LANG_SIMPCHINESE} "发票、客户和波兰 KSeF 系统。测试版,不具法律效力。$\r$\n$\r$\n点击“下一步”继续。"
LangString T_FINISH ${LANG_SIMPCHINESE} "完成"
LangString T_FINISH_TEXT ${LANG_SIMPCHINESE} "程序已安装。您的数据保留在本机。"
LangString T_RUN ${LANG_SIMPCHINESE} "运行 Faktury by Paker"
LangString M_X64 ${LANG_SIMPCHINESE} "本程序需要 64 位 Windows 10 或 11。"
LangString M_SHORTCUT ${LANG_SIMPCHINESE} "发票、客户和 KSeF"

; Uruchomienie programu na koncie użytkownika (bez uprawnień administratora) – przez Eksploratora.
Function RunAsUser
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd

Var FinImg
Function FinishImgShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\fin.bmp" "welcome.bmp"
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\fin.bmp" $FinImg
FunctionEnd

Section "Program" SecMain
  SectionIn RO
  SetShellVarContext all
  ; zamknij działającą wersję (aktualizacja)
  !insertmacro PakerZapiszPrace "Faktury by Paker"
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 400
  ; folder instalacji zawsze kończy się na „Faktury by Paker” – odinstalowanie nie usunie cudzych plików
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "Faktury by Paker"
    StrCpy $INSTDIR "$INSTDIR\Faktury by Paker"
  ${EndIf}
  SetOutPath "$INSTDIR"
  ; stary interfejs usuwany, by nie zostały nieużywane pliki po aktualizacji
  Delete "$INSTDIR\Uninstall Faktury by Paker.exe"
  Delete "$DESKTOP\Faktury by Paker.lnk"
  File /r /x "*.pdb" "${SRCDIR}\*.*"
  File "license.txt"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" "" "$INSTDIR\${EXE}"
  CreateShortCut "$SMPROGRAMS\Faktury by Paker.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "$(M_SHORTCUT)"

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "pakersoft.com"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Odinstaluj.exe" /S'
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" "$0"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

; po cichej aktualizacji z programu (/S /RUN) – uruchom nową wersję na koncie użytkownika
Function .onInstSuccess
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  ${IfNot} ${Errors}
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInit
  Call LangParse
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(M_X64)"
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
  SetRegView 64
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 300
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}"
  DeleteRegKey HKLM "Software\Paker\Faktury"
  !insertmacro PakerUsunSkroty "$INSTDIR\${EXE}" all
  Delete "$SMPROGRAMS\Faktury by Paker.lnk"
  ${un.GetFileName} "$INSTDIR" $0
  ${If} $0 == "Faktury by Paker"
    RMDir /r "$INSTDIR"
  ${Else}
    Delete "$INSTDIR\${EXE}"
    Delete "$INSTDIR\Odinstaluj.exe"
    RMDir "$INSTDIR"
  ${EndIf}
  DeleteRegKey HKLM "${UNINSTKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
