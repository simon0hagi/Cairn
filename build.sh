#!/usr/bin/env bash
# Baut Cairn. `xcode-select` zeigt auf dieser Maschine auf die Command Line Tools,
# deshalb wird Xcode über DEVELOPER_DIR erzwungen — das braucht kein sudo.
set -euo pipefail

cd "$(dirname "$0")"
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

ACTION="${1:-build}"   # build | run | install | clean

# Pfad der gebauten App für eine Konfiguration.
product_path() {
  xcodebuild -project Cairn.xcodeproj -scheme Cairn -configuration "$1" -showBuildSettings 2>/dev/null \
    | awk -F' = ' '/ BUILT_PRODUCTS_DIR/ {d=$2} / FULL_PRODUCT_NAME/ {n=$2} END {print d"/"n}'
}

case "$ACTION" in
  clean)
    xcodebuild -project Cairn.xcodeproj -scheme Cairn clean
    ;;

  install)
    # Release nach /Applications. Die laufende Instanz muss weichen, sonst
    # ersetzt man ein Bündel unter den Füßen des eigenen Prozesses.
    xcodebuild -project Cairn.xcodeproj -scheme Cairn -configuration Release \
               -destination 'platform=macOS' build \
      | grep -E "error:|BUILD (SUCCEEDED|FAILED)" || true

    APP=$(product_path Release)
    [ -d "$APP" ] || { echo "Release-Build nicht gefunden: $APP" >&2; exit 1; }

    pkill -x Cairn 2>/dev/null && sleep 1 || true
    rm -rf /Applications/Cairn.app
    cp -R "$APP" /Applications/Cairn.app
    xattr -dr com.apple.quarantine /Applications/Cairn.app 2>/dev/null || true
    codesign --verify --strict /Applications/Cairn.app || echo "Hinweis: Signatur unvollständig" >&2
    echo "Installiert: /Applications/Cairn.app"
    ;;
  build|run)
    xcodebuild -project Cairn.xcodeproj -scheme Cairn -configuration Debug \
               -destination 'platform=macOS' build \
      | grep -E "error:|warning:|BUILD (SUCCEEDED|FAILED)" || true

    if [ "$ACTION" = run ]; then
      APP=$(xcodebuild -project Cairn.xcodeproj -scheme Cairn -configuration Debug \
                       -showBuildSettings 2>/dev/null \
            | awk -F' = ' '/ BUILT_PRODUCTS_DIR/ {d=$2} / FULL_PRODUCT_NAME/ {n=$2} END {print d"/"n}')
      open "$APP"
    fi
    ;;
  *)
    echo "Verwendung: ./build.sh [build|run|clean]" >&2
    exit 1
    ;;
esac
