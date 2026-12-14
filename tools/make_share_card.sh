#!/usr/bin/env bash
# Optional asset export. The ready-to-serve images are included with the source.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for face in cormorant-garamond-latin-wght-{normal,italic} public-sans-latin-wght-normal; do
  fonttools ttLib.woff2 decompress src/assets/fonts/"$face".woff2 -o "$tmp/$face.ttf" -q
done
fonttools varLib.instancer "$tmp/cormorant-garamond-latin-wght-normal.ttf" wght=650 -o "$tmp/Name.ttf" -q
fonttools varLib.instancer "$tmp/cormorant-garamond-latin-wght-normal.ttf" wght=550 -o "$tmp/Roman.ttf" -q
fonttools varLib.instancer "$tmp/cormorant-garamond-latin-wght-italic.ttf" wght=550 -o "$tmp/Italic.ttf" -q
fonttools varLib.instancer "$tmp/public-sans-latin-wght-normal.ttf" wght=440 -o "$tmp/Sans.ttf" -q
fonttools varLib.instancer "$tmp/public-sans-latin-wght-normal.ttf" wght=600 -o "$tmp/Link.ttf" -q
node tools/share.cjs "$tmp"
