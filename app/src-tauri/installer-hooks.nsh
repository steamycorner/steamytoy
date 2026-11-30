; The last page's "Create desktop shortcut" box starts unticked (steamytoy is in the Start menu anyway).
; Read by the finish page further down in Tauri's installer script, which includes this file first.
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED

; steamytoy installer hooks (Tauri NSIS). steamytoy keeps its data in %APPDATA%\steamytoy,
; which Tauri's own "Delete the application data" checkbox doesn't know about – remove it too.
; Never on an update (UpdateMode = 1), only when the user ticked the box.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current ; the user's own %APPDATA%, also after an install for everyone
    RMDir /r "$APPDATA\steamytoy"
  ${EndIf}
!macroend

; Before installing an update AND before uninstalling: ask a running steamytoy to quit on its own
; ("steamytoy.exe --quit" reaches the running copy). It then stops the toy, ends the Bluetooth scan and
; lets go of the toy cleanly. The installer's own way – closing it by force – skips that, and the toy
; can stay "connected" to Windows: it doesn't show up again until it's switched off and on.
; Waits up to 10 s; if steamytoy is still running after that, the installer's usual close follows.
!macro SteamyToyQuitCleanly
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    nsis_tauri_utils::FindProcess "${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 0
      DetailPrint "Asking steamytoy to close (stops the toy and lets go of it cleanly)…"
      Exec '"$INSTDIR\${MAINBINARYNAME}.exe" --quit'
      StrCpy $1 0
      steamytoy_wait_quit:
        Sleep 250
        IntOp $1 $1 + 1
        nsis_tauri_utils::FindProcess "${MAINBINARYNAME}.exe"
        Pop $0
        ${If} $0 = 0
        ${AndIf} $1 < 40
          Goto steamytoy_wait_quit
        ${EndIf}
      Sleep 500 ; give Windows a moment to drop the Bluetooth connection
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro SteamyToyQuitCleanly
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro SteamyToyQuitCleanly
!macroend
