; Cadora NSIS installer hooks (Tauri 2 hook names)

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
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
