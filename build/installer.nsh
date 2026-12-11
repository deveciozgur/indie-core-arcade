; Indie Core Launchpad — kurulum sihirbazı özelleştirmesi
; Kaldırma: izleyici görev (uygulama kapanırsa yeniden açan zamanlanmış görev) silinir.
; Güncellemede de çalışır; yeni sürüm açılışta görevi yeniden kurar.
!macro customUnInstall
  nsExec::Exec 'schtasks /Delete /F /TN "IndieCoreLaunchpad-Watchdog"'
!macroend

; Bitiş sayfası: "Indie Core Launchpad'i Şimdi Çalıştır" kutusu işaretli gelir.
!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_FINISHPAGE_RUN_TEXT "Indie Core Launchpad'i Şimdi Çalıştır"
  !insertmacro MUI_PAGE_FINISH
!macroend
