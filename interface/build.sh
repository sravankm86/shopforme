#!/bin/sh
# Build a single Airtable custom-element source; compact repeated strings and keys
# without changing values. Optional second argument sets the initial tab.
set -e
cd "$(dirname "$0")"
OUT="${1:-dist/element.tsx}"
TAB="${2:-outfits}"
mkdir -p "$(dirname "$OUT")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
npx --yes esbuild@0.24.0 source.tsx --define:INITIAL_TAB="\"$TAB\"" --bundle --format=esm --minify --charset=utf8 --target=es2020 --jsx-factory=h --jsx-fragment=Fragment --loader:.tsx=tsx --external:react --external:react-dom --external:'@airtable/*' --outfile="$TMP/element.js" --log-level=warning
node --expose-internals compact-bundle.cjs "$TMP/element.js" "$TMP/compact.js"
npx --yes terser@5.37.0 "$TMP/compact.js" --module --compress passes=3 --mangle toplevel --format quote_style=1 -o "$TMP/final.js"
{ echo '// @ts-nocheck'; cat "$TMP/final.js"; } > "$OUT"
wc -c "$OUT"
