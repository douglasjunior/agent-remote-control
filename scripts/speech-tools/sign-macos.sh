#!/usr/bin/env bash
# Signs the Mach-O files of a directory and notarizes them.
# Usage: sign-macos.sh <dir>
# Environment: APPLE_SIGNING_IDENTITY, APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID
set -euo pipefail

dir="$1"

find "$dir" -type f \( -name 'whisper-cli' -o -name 'ffmpeg' -o -name '*.dylib' \) | while read -r file; do
  codesign --force --timestamp --options runtime --sign "$APPLE_SIGNING_IDENTITY" "$file"
done

zip_path="$(mktemp -d)/notarize.zip"
ditto -c -k --keepParent "$dir" "$zip_path"
xcrun notarytool submit "$zip_path" \
  --apple-id "$APPLE_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD" \
  --team-id "$APPLE_TEAM_ID" \
  --wait
