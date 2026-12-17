#!/bin/sh
# Builds interface/source.tsx into the single minified file that Airtable's
# custom element accepts (the element has a ~64 KB source limit).
# usage: ./build.sh [out-file]   (default: dist/element.tsx)
set -e
cd "$(dirname "$0")"
OUT="${1:-dist/element.tsx}"
mkdir -p "$(dirname "$OUT")"
npx --yes esbuild@0.24.0 source.tsx --bundle --format=esm --minify --charset=utf8 --target=es2020 --jsx-factory=h --jsx-fragment=Fragment \
  --loader:.tsx=tsx --external:react --external:react-dom --external:'@airtable/*' \
  --outfile=/tmp/element.js --log-level=warning
{ echo '// @ts-nocheck'; cat /tmp/element.js; } > "$OUT"
wc -c "$OUT"
