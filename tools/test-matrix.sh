#!/bin/sh
# Full UI matrix: every language × 6 scenarios at three iPhone sizes, against a test build (npm run build:test;
# npm run preview:test → port 5432). Usage: sh tools/test-matrix.sh [games-per-language]
G=${1:-6}
for sz in "375 667" "390 844" "430 932"; do
  set -- $sz
  echo "== $1x$2"
  GV_URL=${GV_URL:-http://localhost:5432/} node tools/e2e.ts "$1" "$2" all --games "$G" 2>&1 | grep -v '^    at\|^ok '
done
