; Cadora NSIS installer hooks (Tauri 2 hook names)

; Versions before 1.2.45 were installed as "WebCAD" (WebCAD.exe, own uninstall entry). The product
; rename makes Windows treat Cadora as a different program, so both stayed installed side by side,
; sharing the "DXF drawing"/"DWG drawing" file types. Uninstalling WebCAD then deleted those file
; types and double-clicking a drawing no longer opened Cadora. Remove the old install first,
; quietly: its uninstaller keeps settings, the licence and backups (shared app id) when silent.
!macro CADORA_REMOVE_WEBCAD ROOT
  ReadRegStr $R8 ${ROOT} "Software\Microsoft\Windows\CurrentVersion\Uninstall\WebCAD" "UninstallString"
  ${If} $R8 != ""
    StrCpy $R9 $R8 1
    ${If} $R9 == '"'
      StrCpy $R8 $R8 "" 1
      StrCpy $R8 $R8 -1
    ${EndIf}
    ${GetParent} $R8 $R9
    ${If} ${FileExists} "$R8"
      nsis_tauri_utils::FindProcess "WebCAD.exe"
      Pop $R7
      ${If} $R7 = 0
        DetailPrint "WebCAD is running, so the earlier WebCAD install is kept for now."
      ${Else}
        DetailPrint "Removing the earlier WebCAD install (replaced by Cadora; settings and licence are kept)"
        ExecWait '"$R8" /S _?=$R9'
        Delete "$R8"
        RMDir "$R9"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !if "${MAINBINARYNAME}" != "WebCAD"
    !insertmacro CADORA_REMOVE_WEBCAD HKCU
    !insertmacro CADORA_REMOVE_WEBCAD HKLM
  !endif
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Firewall exception so AI features work without firewall popups.
  ; Rules from versions named WebCAD are replaced by the Cadora ones.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="WebCAD"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="WebCAD Inbound"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Cadora"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Cadora Inbound"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Cadora" dir=out action=allow program="$INSTDIR\${MAINBINARYNAME}.exe" enable=yes profile=any protocol=tcp'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Cadora Inbound" dir=in action=allow program="$INSTDIR\${MAINBINARYNAME}.exe" enable=yes profile=any protocol=tcp'

  ; List Cadora under "Open with" for drawings without taking over the default app
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "Cadora"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".dwg" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".dxf" ""
  WriteRegStr SHCTX "Software\Classes\.dwg\OpenWithList\${MAINBINARYNAME}.exe" "" ""
  WriteRegStr SHCTX "Software\Classes\.dxf\OpenWithList\${MAINBINARYNAME}.exe" "" ""
  WriteRegStr SHCTX "Software\Classes\.dwg\OpenWithProgids" "DWG drawing" ""
  WriteRegStr SHCTX "Software\Classes\.dxf\OpenWithProgids" "DXF drawing" ""

  ; Drawings the user set to "Always open with WebCAD" still point at WebCAD.exe, which is gone:
  ; send them to Cadora (hidden from the "Open with" list so Cadora is not listed twice).
  !if "${MAINBINARYNAME}" != "WebCAD"
    ReadRegStr $R8 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WebCAD" "UninstallString"
    ReadRegStr $R9 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\WebCAD" "UninstallString"
    ${If} $R8 == ""
    ${AndIf} $R9 == ""
      WriteRegStr SHCTX "Software\Classes\Applications\WebCAD.exe" "FriendlyAppName" "Cadora"
      WriteRegStr SHCTX "Software\Classes\Applications\WebCAD.exe" "NoOpenWith" ""
      WriteRegStr SHCTX "Software\Classes\Applications\WebCAD.exe\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
      WriteRegStr SHCTX "Software\Classes\Applications\WebCAD.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
    ${EndIf}
  !endif
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Cadora"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Cadora Inbound"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="WebCAD"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="WebCAD Inbound"'

  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey SHCTX "Software\Classes\.dwg\OpenWithList\${MAINBINARYNAME}.exe"
  DeleteRegKey SHCTX "Software\Classes\.dxf\OpenWithList\${MAINBINARYNAME}.exe"
  DeleteRegValue SHCTX "Software\Classes\.dwg\OpenWithProgids" "DWG drawing"
  DeleteRegValue SHCTX "Software\Classes\.dxf\OpenWithProgids" "DXF drawing"
  !if "${MAINBINARYNAME}" != "WebCAD"
    ReadRegStr $R8 SHCTX "Software\Classes\Applications\WebCAD.exe\shell\open\command" ""
    ${If} $R8 == '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
      DeleteRegKey SHCTX "Software\Classes\Applications\WebCAD.exe"
    ${EndIf}
  !endif
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
