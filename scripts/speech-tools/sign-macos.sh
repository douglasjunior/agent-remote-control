#!/usr/bin/env bash
# Signs the Mach-O files of a directory and notarizes them.
# Usage: sign-macos.sh <dir>
# Environment: APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID; the Developer ID Application identity of
# APPLE_TEAM_ID must be in a keychain the search list holds.
set -euo pipefail

dir="$1"
identity="$(security find-identity -v -p codesigning | grep "Developer ID Application: .*($APPLE_TEAM_ID)" | head -1 | sed -E 's/^ *[0-9]+\) ([0-9A-F]+) .*/\1/')"
if [ -z "$identity" ]; then
  echo "No Developer ID Application identity of team $APPLE_TEAM_ID in the keychains" >&2
  exit 1
fi

find "$dir" -type f \( -name 'whisper-cli' -o -name 'ffmpeg' -o -name '*.dylib' \) | while read -r file; do
  codesign --force --timestamp --options runtime --sign "$identity" "$file"
done

zip_path="$(mktemp -d)/notarize.zip"
ditto -c -k --keepParent "$dir" "$zip_path"
xcrun notarytool submit "$zip_path" \
  --apple-id "$APPLE_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD" \
  --team-id "$APPLE_TEAM_ID" \
  --wait
