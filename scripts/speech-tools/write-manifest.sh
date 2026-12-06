#!/usr/bin/env bash
# Writes speech-tools-manifest.json for the archives in a directory.
# Usage: write-manifest.sh <archives-dir> <repository>
set -euo pipefail

dir="$1"
repository="$2"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=versions.env
source "$here/versions.env"

base="https://github.com/$repository/releases/download/speech-tools-$SPEECH_TOOLS_VERSION"
entries="{}"

for archive in "$dir"/speech-tools-*.tar.gz "$dir"/speech-tools-*.zip; do
  [ -f "$archive" ] || continue
  file="$(basename "$archive")"
  key="${file#speech-tools-}"
  key="${key%.tar.gz}"
  key="${key%.zip}"
  sha="$(sha256sum "$archive" | cut -d' ' -f1)"
  size="$(wc -c < "$archive" | tr -d ' ')"
  entries="$(jq --arg key "$key" --arg url "$base/$file" --arg sha "$sha" --argjson size "$size" \
    '.[$key] = {url: $url, sha256: $sha, size: $size}' <<< "$entries")"
done

jq -n --arg version "$SPEECH_TOOLS_VERSION" --argjson archives "$entries" \
  '{version: $version, archives: $archives}' > "$dir/speech-tools-manifest.json"
