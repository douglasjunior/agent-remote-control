# Included by the NSIS installer (nsis.include of electron-builder.yml).
#
# The installer keeps a copy of itself in the updater cache (%LOCALAPPDATA%\<name>-updater), where electron-updater also
# downloads the next version; electron-builder's uninstaller leaves that folder behind. An install over an existing one
# runs the old uninstaller with --updated, which keeps the folder for the version being installed.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    # The cache is per user, like the one the installer fills.
    ${if} $installMode == "all"
      SetShellVarContext current
    ${endIf}
    ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R0
    RMDir /r "$R0"
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  ${endIf}
!macroend
