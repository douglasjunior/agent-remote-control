#!/usr/bin/env bash
# Assembles bin/ from the given directories and writes the archive.
# Usage: package.sh <archive-name-without-extension> <platform> <output-dir> <dir-with-files>...
# Windows gets a .zip, every other platform a .tar.gz.
set -euo pipefail

name="$1"
platform="$2"
out="$3"
shift 3

stage="$(mktemp -d)"
mkdir -p "$stage/bin" "$out"
out="$(cd "$out" && pwd)"

for dir in "$@"; do
  cp -P "$dir"/* "$stage/bin/"
done

if [ "$platform" = "win32" ]; then
  (cd "$stage" && 7z a -tzip -bso0 "$out/$name.zip" bin)
else
  tar -czf "$out/$name.tar.gz" -C "$stage" bin
fi
rm -rf "$stage"
