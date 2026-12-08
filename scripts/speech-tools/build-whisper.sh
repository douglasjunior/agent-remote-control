#!/usr/bin/env bash
# Builds whisper-cli and its ggml backends from the pinned whisper.cpp tag.
# Usage: build-whisper.sh <platform> <arch> <variant> <output-dir>
#   platform: darwin | linux | win32
#   arch:     arm64 | x64
#   variant:  default | cuda
# The output directory receives the files that belong in bin/ of the archive.
set -euo pipefail

platform="$1"
arch="$2"
variant="$3"
out="$4"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=versions.env
source "$here/versions.env"

mkdir -p "$out"
out="$(cd "$out" && pwd)"

work="$(mktemp -d)"
git clone --depth 1 --branch "$WHISPER_CPP_TAG" https://github.com/ggml-org/whisper.cpp "$work/src"
commit="$(git -C "$work/src" rev-parse HEAD)"
if [ -z "$WHISPER_CPP_COMMIT" ] || [ "$commit" != "$WHISPER_CPP_COMMIT" ]; then
  echo "whisper.cpp $WHISPER_CPP_TAG is $commit, not WHISPER_CPP_COMMIT ('$WHISPER_CPP_COMMIT') of versions.env" >&2
  exit 1
fi

flags=(-DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DBUILD_SHARED_LIBS=ON)
# The libraries and the ggml backends land beside whisper-cli, which the copy below takes as one folder.
flags+=("-DCMAKE_RUNTIME_OUTPUT_DIRECTORY=$work/build/bin" "-DCMAKE_LIBRARY_OUTPUT_DIRECTORY=$work/build/bin")

case "$platform-$arch-$variant" in
  darwin-arm64-default)
    flags+=(-DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON -DWHISPER_COREML=ON -DWHISPER_COREML_ALLOW_FALLBACK=ON -DGGML_NATIVE=OFF -DCMAKE_OSX_ARCHITECTURES=arm64)
    ;;
  darwin-x64-default)
    flags+=(-DGGML_METAL=OFF -DGGML_BLAS=ON -DGGML_BLAS_VENDOR=Apple -DGGML_NATIVE=OFF -DCMAKE_OSX_ARCHITECTURES=x86_64)
    ;;
  linux-x64-default | win32-x64-default)
    flags+=(-DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DGGML_NATIVE=OFF -DGGML_VULKAN=ON)
    ;;
  linux-x64-cuda | win32-x64-cuda)
    flags+=(-DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DGGML_NATIVE=OFF -DGGML_CUDA=ON)
    ;;
  *)
    echo "Unsupported target: $platform-$arch-$variant" >&2
    exit 1
    ;;
esac

# whisper-cli finds its libraries beside itself once packaged.
if [ "$platform" = "linux" ]; then
  flags+=(-DCMAKE_BUILD_WITH_INSTALL_RPATH=ON '-DCMAKE_INSTALL_RPATH=$ORIGIN')
elif [ "$platform" = "darwin" ]; then
  flags+=(-DCMAKE_BUILD_WITH_INSTALL_RPATH=ON -DCMAKE_INSTALL_RPATH=@loader_path)
fi

cmake -S "$work/src" -B "$work/build" "${flags[@]}"
cmake --build "$work/build" --config Release -j "$(nproc 2>/dev/null || sysctl -n hw.ncpu)" --target whisper-cli

# Multi-config generators (Visual Studio) put the files in Release/.
bindir="$work/build/bin"
[ -d "$bindir/Release" ] && bindir="$bindir/Release"

if [ "$variant" = "cuda" ]; then
  # The CUDA archive carries the backend and the CUDA runtime, to unpack beside the default archive's files.
  find "$bindir" -maxdepth 1 \( -name 'ggml-cuda*' -o -name 'libggml-cuda*' \) -exec cp -P {} "$out/" \;
  cuda_root="${CUDA_PATH:-/usr/local/cuda}"
  if [ "$platform" = "win32" ]; then
    find "$cuda_root/bin" -maxdepth 2 \( -name 'cudart64_*.dll' -o -name 'cublas64_*.dll' -o -name 'cublasLt64_*.dll' \) -exec cp {} "$out/" \;
    required=('ggml-cuda.dll' 'cudart64_*.dll' 'cublas64_*.dll' 'cublasLt64_*.dll')
  else
    # lib64 is a link to targets/x86_64-linux/lib, which -H follows.
    find -H "$cuda_root/lib64" -maxdepth 1 \( -name 'libcudart.so*' -o -name 'libcublas.so*' -o -name 'libcublasLt.so*' \) -exec cp -P {} "$out/" \;
    required=('libggml-cuda.so' 'libcudart.so.*' 'libcublas.so.*' 'libcublasLt.so.*')
  fi
  # A missing runtime library would only show on a machine without the CUDA toolkit, so it fails the build here.
  for pattern in "${required[@]}"; do
    if ! compgen -G "$out/$pattern" > /dev/null; then
      echo "The CUDA archive lacks $pattern" >&2
      exit 1
    fi
  done
else
  find "$bindir" -maxdepth 1 \( -name 'whisper-cli' -o -name 'whisper-cli.exe' \) -exec cp -P {} "$out/" \;
  # The shared libraries land beside their targets (src/, ggml/src/) or in bin/, depending on the platform.
  find "$work/build" -not -path '*/CMakeFiles/*' \( -name '*.dll' -o -name '*.so' -o -name '*.so.*' -o -name '*.dylib' \) -exec cp -P {} "$out/" \;
fi

rm -rf "$work"
