#!/bin/sh
# Builds the Billingua server downloads for Linux and Windows into server/release/.
#   sh server/build.sh            # builds the web app first
#   sh server/build.sh --skip-web # reuse the existing dist/
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
V=$(node -p "require('./package.json').version")
[ "${1:-}" = --skip-web ] || npm run build
rm -rf server/web server/release && mkdir -p server/release
cp -r dist server/web

cd server
export CGO_ENABLED=0 GOTOOLCHAIN=auto # go.mod pins the Go release (security fixes); auto fetches it if missing
WINRES=$(command -v go-winres || echo "$(go env GOPATH)/bin/go-winres")
if [ -x "$WINRES" ]; then
  "$WINRES" simply --arch amd64,arm64 --icon ../public/icon-512.png --manifest cli \
    --product-name Billingua --file-description "Billingua e-invoice studio server" \
    --product-version "$V.0" --file-version "$V.0" --copyright "MIT licence" --original-filename billingua-server.exe
else
  echo "go-winres not found: the Windows program will have no icon (go install github.com/tc-hib/go-winres@v0.3.3)" >&2
fi
LDFLAGS="-s -w -X main.version=$V"

pkg() { # os arch label
  out="release/billingua-server-$V-$3"
  mkdir -p "$out"
  if [ "$1" = windows ]; then
    GOOS=windows GOARCH=$2 go build -trimpath -ldflags "$LDFLAGS" -o "$out/billingua-server.exe" .
    cp dist-files/windows/* "$out/"
    for f in README.txt install.ps1 uninstall.ps1; do sed -i 's/\r*$/\r/' "$out/$f"; done
    sed 's/\r*$/\r/' ../LICENSE > "$out/LICENSE.txt"
    (cd release && zip -qr "billingua-server-$V-$3.zip" "billingua-server-$V-$3")
  else
    GOOS=linux GOARCH=$2 go build -trimpath -ldflags "$LDFLAGS" -o "$out/billingua-server" .
    cp dist-files/linux/* "$out/" && cp ../LICENSE "$out/"
    chmod 755 "$out/billingua-server" "$out/install.sh" "$out/uninstall.sh"
    (cd release && tar -czf "billingua-server-$V-$3.tar.gz" --owner=0 --group=0 "billingua-server-$V-$3")
  fi
  rm -rf "$out"
}
pkg linux amd64 linux-x64
pkg linux arm64 linux-arm64
pkg windows amd64 windows-x64
pkg windows arm64 windows-arm64
rm -f rsrc_windows_*.syso
(cd release && sha256sum * > SHA256SUMS.txt)
ls -l release
