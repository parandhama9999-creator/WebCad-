; Cadora NSIS installer hooks (Tauri 2 hook names)

; Versions before 1.2.45 were installed as "WebCAD". Windows treats the renamed product as a
; different program, so WebCAD stayed installed next to Cadora. Both use the same program file
; (${MAINBINARYNAME}.exe) and the same "DXF drawing"/"DWG drawing" file types, so uninstalling
; WebCAD deleted Cadora's file types and its "Open with" entry, and drawings no longer opened.
; Remove the old install quietly (a silent uninstall keeps settings, the licence and backups,
; which live in the shared app-id folder). This runs after Cadora's files are in place, when the
; installer has already closed the running app; Cadora's entries are written again afterwards.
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
    ${AndIf} $R9 != $INSTDIR
      DetailPrint "Removing the earlier WebCAD install (replaced by Cadora; settings and licence are kept)"
      ExecWait '"$R8" /S _?=$R9'
      Delete "$R8"
      RMDir "$R9"
    ${EndIf}
  ${EndIf}
!macroend

; The drawing file types, as Tauri writes them from tauri.conf.json "fileAssociations".
!macro CADORA_FILE_TYPE EXT CLASS DESCRIPTION
  WriteRegStr SHCTX "Software\Classes\.${EXT}" "" "${CLASS}"
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${CLASS}" ""
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithList\${MAINBINARYNAME}.exe" "" ""
  WriteRegStr SHCTX "Software\Classes\${CLASS}" "" "${DESCRIPTION}"
  WriteRegStr SHCTX "Software\Classes\${CLASS}\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\${CLASS}\shell" "" "open"
  WriteRegStr SHCTX "Software\Classes\${CLASS}\shell\open" "" "Open with ${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\${CLASS}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro CADORA_REMOVE_WEBCAD HKCU
  !insertmacro CADORA_REMOVE_WEBCAD HKLM

  ; Firewall exception so AI features work without firewall popups.
  ; Rules from versions named WebCAD are replaced by the Cadora ones.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="WebCAD"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="WebCAD Inbound"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Cadora"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Cadora Inbound"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Cadora" dir=out action=allow program="$INSTDIR\${MAINBINARYNAME}.exe" enable=yes profile=any protocol=tcp'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Cadora Inbound" dir=in action=allow program="$INSTDIR\${MAINBINARYNAME}.exe" enable=yes profile=any protocol=tcp'

  ; Double-click and "Open with" for drawings (written again: removing WebCAD deletes them)
  !insertmacro CADORA_FILE_TYPE "dxf" "DXF drawing" "Drawing Exchange Format"
  !insertmacro CADORA_FILE_TYPE "dwg" "DWG drawing" "DWG drawing"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "Cadora"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".dwg" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".dxf" ""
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
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
