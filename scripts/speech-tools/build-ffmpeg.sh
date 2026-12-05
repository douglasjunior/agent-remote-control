#!/usr/bin/env bash
# Builds the minimal LGPL ffmpeg that voice messages need.
# Usage: build-ffmpeg.sh <output-dir> [extra configure flags...]
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=versions.env
source "$here/versions.env"

out="$1"
shift
mkdir -p "$out"
out="$(cd "$out" && pwd)"

work="$(mktemp -d)"
curl -fsSL "https://ffmpeg.org/releases/ffmpeg-${FFMPEG_VERSION}.tar.xz" -o "$work/ffmpeg.tar.xz"
sum="$( (sha256sum "$work/ffmpeg.tar.xz" 2>/dev/null || shasum -a 256 "$work/ffmpeg.tar.xz") | cut -d' ' -f1)"
if [ -z "$FFMPEG_SHA256" ] || [ "$sum" != "$FFMPEG_SHA256" ]; then
  echo "ffmpeg-${FFMPEG_VERSION}.tar.xz has SHA-256 $sum, not FFMPEG_SHA256 ('$FFMPEG_SHA256') of versions.env" >&2
  exit 1
fi
tar -xJf "$work/ffmpeg.tar.xz" -C "$work"
cd "$work/ffmpeg-${FFMPEG_VERSION}"

./configure \
  --prefix="$work/install" \
  --disable-everything \
  --disable-autodetect \
  --disable-doc \
  --disable-debug \
  --disable-network \
  --disable-ffplay \
  --disable-ffprobe \
  --disable-shared \
  --enable-static \
  --enable-small \
  --enable-ffmpeg \
  --enable-swresample \
  --enable-protocol=file \
  --enable-demuxer=matroska,ogg,mov,wav \
  --enable-decoder=opus,vorbis,aac,mp3,mp3float,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s32le,pcm_f32le,pcm_u8,pcm_alaw,pcm_mulaw \
  --enable-parser=opus,vorbis,aac,mpegaudio \
  --enable-encoder=pcm_s16le \
  --enable-muxer=wav \
  --enable-filter=aresample,anull,aformat \
  --enable-bsf=aac_adtstoasc \
  "$@"

make -j"$(nproc 2>/dev/null || sysctl -n hw.ncpu)"
make install

ext=""
[ -f "$work/install/bin/ffmpeg.exe" ] && ext=".exe"
cp "$work/install/bin/ffmpeg$ext" "$out/ffmpeg$ext"
rm -rf "$work"
