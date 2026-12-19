#!/bin/sh
# Build the two Airtable custom-element sources. Each bundle must stay under 98 KB.
# Settings is a separate entry and is never packed into dist/element.tsx.
set -e
cd "$(dirname "$0")"
mkdir -p dist
build_one() {
  SRC="$1"
  OUT="$2"
  TAB="$3"
  TMP=$(mktemp -d)
  npx --yes esbuild@0.24.0 "$SRC" --define:INITIAL_TAB="\"$TAB\"" --bundle --format=esm --minify --charset=utf8 --target=es2020 --jsx-factory=h --jsx-fragment=Fragment --loader:.tsx=tsx --external:react --external:react-dom --external:'@airtable/*' --outfile="$TMP/element.js" --log-level=warning
  node --expose-internals compact-bundle.cjs "$TMP/element.js" "$TMP/compact.js"
  npx --yes terser@5.37.0 "$TMP/compact.js" --module --compress passes=5 --mangle toplevel --format quote_style=1 -o "$TMP/final.js"
  { echo '// @ts-nocheck'; cat "$TMP/final.js"; } > "$OUT"
  rm -rf "$TMP"
  wc -c "$OUT"
}
if [ -n "$1" ]; then
  build_one "${3:-source.tsx}" "$1" "${2:-outfits}"
else
  build_one source.tsx dist/element.tsx outfits
  build_one settings.tsx dist/settings-element.tsx settings
fi
