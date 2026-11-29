#!/bin/sh
# Builds the browser version into web/dist (static files, any web server):
#
#   web/build.sh [--data DIR]...     then   node web/serve.mjs  (or bun)
#
# --data DIR (repeatable, one per episode: --data KEEN4 --data KEEN5 ...)
# copies the original data files to dist/data/k<episode>, so the page's
# episode menu shows them, with the title screen extracted as
# dist/data/k<episode>/title.png (by the native game, --dump-title).
# Without --data the KEEN4, KEEN5 and KEEN6 directories (any case) next to
# web/ are used, those that exist; --no-data serves none. Episodes without
# served files can be added in the page (they stay in the browser). Don't publish dist/data with game data you may not
# distribute (the Keen 4 shareware may be).
set -e
DATAS=
NODATA=
while [ $# -gt 0 ]; do
  case "$1" in
    --data) DATAS="$DATAS$(cd "$2" && pwd)
"; shift 2 ;;
    --no-data) NODATA=1; shift ;;
    *) echo "usage: $0 [--data DIR]... | --no-data" >&2; exit 1 ;;
  esac
done
cd "$(dirname "$0")"
if [ -z "$DATAS" ] && [ -z "$NODATA" ]; then
  for ep in 4 5 6; do
    for d in ../KEEN$ep ../Keen$ep ../keen$ep; do
      if [ -d "$d" ]; then
        DATAS="$DATAS$(cd "$d" && pwd)
"
        break
      fi
    done
  done
fi
wasm-pack build --release --target web --no-typescript --no-pack --out-dir pkg
rm -rf dist
mkdir -p dist/pkg
cp www/* dist/
cp ../icon.png dist/
cp pkg/keen_web.js pkg/keen_web_bg.wasm dist/pkg/
if [ -n "$DATAS" ]; then
  # the native game extracts the title screens
  (cd .. && cargo build --release --bin keen4)
  KEEN=../target/release/keen4
  echo "$DATAS" | while IFS= read -r DATA; do
    [ -n "$DATA" ] || continue
    ep=$(ls "$DATA" | sed -n 's/^[Ee][Gg][Aa][Gg][Rr][Aa][Pp][Hh]\.[Cc][Kk]\([456]\)$/\1/p' | head -n 1)
    if [ -z "$ep" ]; then
      echo "no EGAGRAPH.CK4/5/6 in $DATA" >&2
      exit 1
    fi
    mkdir -p "dist/data/k$ep"
    list=
    for f in "$DATA"/*; do
      n=$(basename "$f")
      u=$(echo "$n" | tr '[:lower:]' '[:upper:]')
      case "$u" in
        CONFIG.*|SAVEGAM*|DEMO*) continue ;;
        *.CK4|*.CK5|*.CK6|*.EXE) cp "$f" "dist/data/k$ep/" && list="$list${list:+,}\"$n\"" ;;
      esac
    done
    "$KEEN" --data "$DATA" --dump-title "dist/data/k$ep/title.png" >/dev/null
    echo "\"$ep\":[$list]" > "dist/data/k$ep.json"
    echo "Keen $ep data files: [$list]"
  done
  # {"4":[...],"5":[...]}
  (printf '{'; cat dist/data/k?.json | paste -sd, -; printf '}') | tr -d '\n' > dist/data/files.json
  rm -f dist/data/k?.json
fi
echo "built web/dist ($(du -h dist/pkg/keen_web_bg.wasm | cut -f1) wasm)"
