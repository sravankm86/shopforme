#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
python3 - "$tmp/test.ts" <<'PY'
import pathlib, re, sys
src=pathlib.Path("source.tsx").read_text()
helpers=src[src.index("const SINGLE_OWNER ="):src.index("function OwnerLine",src.index("const SINGLE_OWNER ="))]
helpers=re.sub(r"function useScopedRecords[\s\S]*?\n}\n","",helpers)
pathlib.Path(sys.argv[1]).write_text("const fieldIn=(t:any,n:string)=>t.fields[n]??null;\n"+helpers+pathlib.Path("test-family-scope.ts").read_text())
PY
npx --yes esbuild@0.24.0 "$tmp/test.ts" --platform=node --format=cjs --outfile="$tmp/test.cjs" --log-level=warning
node "$tmp/test.cjs"
