#!/bin/sh
# Makes the KTX2 copies of the large colour textures. Graphics cards keep these compressed, at a quarter of the memory or less.
# Needs dwebp, ffmpeg and `ktx` from github.com/KhronosGroup/KTX-Software:   KTX=/path/to/ktx sh scripts/encode-textures.sh
# Left as WebP: the normal maps (blocky when small, 3 to 7 times the download when good), plaster (yellow specks), bark (twice the download) and woods-ridge (tiny).
set -e
cd "$(dirname "$0")/../apps/web/public/textures"
TMP=$(mktemp -d); trap 'rm -r "$TMP"' EXIT
for name in grass dry concrete paver woods-leaves woods-far; do
  case $name in woods-*) pixels=rgba; format=R8G8B8A8_SRGB; turn=null;; *) pixels=rgb24; format=R8G8B8_SRGB; turn=vflip;; esac # a compressed picture cannot be flipped while loading
  dwebp -quiet $name.webp -o "$TMP/a.png"
  ffmpeg -y -loglevel error -i "$TMP/a.png" -vf $turn -pix_fmt $pixels "$TMP/b.png"
  "${KTX:-ktx}" create --format $format --assign-tf srgb --assign-primaries bt709 --generate-mipmap --encode basis-lz --clevel 2 --qlevel 230 "$TMP/b.png" $name.ktx2
done
