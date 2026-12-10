#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

BUILD_TYPE="${1:-debug}"

if [ ! -x "./gradlew" ]; then
    chmod +x ./gradlew
fi

case "$BUILD_TYPE" in
    debug)
        ./gradlew :app:assembleDebug --stacktrace
        echo "Built debug APK: app/build/outputs/apk/debug/app-debug.apk"
        ;;
    release)
        ./gradlew :app:assembleRelease --stacktrace
        echo "Built release APK: app/build/outputs/apk/release/app-release-unsigned.apk"
        ;;
    *)
        echo "Usage: $0 [debug|release]"
        exit 1
        ;;
esac
