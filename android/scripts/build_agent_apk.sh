#!/usr/bin/env bash
# Parameterized agent APK build + production signing for dashboard / CI.
#
# Build injection (optional):
#   SERVER_URL, APP_NAME, APPLICATION_ID, CERT_SHA256, VERSION_NAME, VERSION_CODE
#   BUILD_TYPE=debug|release   OUT_DIR   BUILD_ID
#
# Signing (release — required for production installability):
#   APK_KEYSTORE        path to JKS/PKCS12 (or ignored when STORE_TYPE=PKCS11)
#   APK_KEY_ALIAS       key alias
#   APK_STORE_PASS      keystore password (prefer file/env secret; never log)
#   APK_KEY_PASS        key password (defaults to APK_STORE_PASS)
#   STORE_TYPE          JKS (default) | PKCS12 | PKCS11
#   PKCS11_CFG          SunPKCS11 config path when STORE_TYPE=PKCS11
#   SIGN_RELEASE=1      force sign (default: sign release always when keystore configured)
#   REQUIRE_SIGNED=1    fail the job if release cannot be signed (default: 1 for release)
#
# Debug builds are signed by the Android debug keystore automatically.
set -euo pipefail

# Prefer CI-friendly memory limits unless the caller already set GRADLE_OPTS.
export GRADLE_OPTS="${GRADLE_OPTS:--Xmx2g -XX:MaxMetaspaceSize=512m -Dorg.gradle.daemon=false -Dorg.gradle.workers.max=2 -Dorg.gradle.parallel=false}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

BUILD_TYPE="${BUILD_TYPE:-debug}"
SERVER_URL="${SERVER_URL:-}"
APP_NAME="${APP_NAME:-System Service}"
APPLICATION_ID="${APPLICATION_ID:-com.platform.agent}"
CERT_SHA256="${CERT_SHA256:-}"
VERSION_NAME="${VERSION_NAME:-1.0.0}"
VERSION_CODE="${VERSION_CODE:-1}"
BUILD_ID="${BUILD_ID:-local}"
OUT_DIR="${OUT_DIR:-}"

STORE_TYPE="${STORE_TYPE:-JKS}"
APK_KEYSTORE="${APK_KEYSTORE:-${KEYSTORE:-}}"
APK_KEY_ALIAS="${APK_KEY_ALIAS:-${KEY_ALIAS:-}}"
APK_STORE_PASS="${APK_STORE_PASS:-${STORE_PASS:-}}"
APK_KEY_PASS="${APK_KEY_PASS:-${KEY_PASS:-$APK_STORE_PASS}}"
PKCS11_CFG="${PKCS11_CFG:-}"
REQUIRE_SIGNED="${REQUIRE_SIGNED:-}"
SIGN_RELEASE="${SIGN_RELEASE:-1}"

if [ -z "$REQUIRE_SIGNED" ]; then
  if [ "$BUILD_TYPE" = "release" ]; then
    REQUIRE_SIGNED=1
  else
    REQUIRE_SIGNED=0
  fi
fi

if [ ! -x "./gradlew" ]; then
  chmod +x ./gradlew
fi

GRADLE_ARGS=(
  "-Pplatform.serverUrl=${SERVER_URL}"
  "-Pplatform.appName=${APP_NAME}"
  "-Pplatform.applicationId=${APPLICATION_ID}"
  "-Pplatform.certSha256=${CERT_SHA256}"
  "-Pplatform.versionName=${VERSION_NAME}"
  "-Pplatform.versionCode=${VERSION_CODE}"
)

# Optional Gradle-native release signing (same secrets) — used when keystore is a file path.
if [ "$BUILD_TYPE" = "release" ] && [ -n "$APK_KEYSTORE" ] && [ -n "$APK_KEY_ALIAS" ] && [ "$STORE_TYPE" != "PKCS11" ]; then
  GRADLE_ARGS+=(
    "-Pplatform.storeFile=${APK_KEYSTORE}"
    "-Pplatform.storePassword=${APK_STORE_PASS}"
    "-Pplatform.keyAlias=${APK_KEY_ALIAS}"
    "-Pplatform.keyPassword=${APK_KEY_PASS}"
  )
fi

echo "==> Building agent APK ($BUILD_TYPE)"
echo "    applicationId=$APPLICATION_ID"
echo "    serverUrl=${SERVER_URL:-<empty>}"
echo "    version=$VERSION_NAME ($VERSION_CODE)"
echo "    signing: store_type=$STORE_TYPE alias=${APK_KEY_ALIAS:-<none>} require_signed=$REQUIRE_SIGNED"

SIGNED=0
SIGNER="none"

case "$BUILD_TYPE" in
  debug)
    ./gradlew :app:assembleDebug --stacktrace "${GRADLE_ARGS[@]}"
    SRC="app/build/outputs/apk/debug/app-debug.apk"
    SIGNED=1
    SIGNER="android-debug"
    ;;
  release)
    ./gradlew :app:assembleRelease --stacktrace "${GRADLE_ARGS[@]}"
    if [ -f "app/build/outputs/apk/release/app-release.apk" ]; then
      SRC="app/build/outputs/apk/release/app-release.apk"
      SIGNED=1
      SIGNER="gradle"
    else
      SRC="app/build/outputs/apk/release/app-release-unsigned.apk"
    fi
    ;;
  *)
    echo "Usage: BUILD_TYPE=debug|release $0" >&2
    exit 1
    ;;
esac

if [ ! -f "$SRC" ]; then
  echo "ERROR: APK not found at $SRC" >&2
  exit 2
fi

# Production path: zipalign + apksigner when release is still unsigned or re-sign requested.
if [ "$BUILD_TYPE" = "release" ] && [ "$SIGN_RELEASE" = "1" ]; then
  if [ -z "$APK_KEY_ALIAS" ]; then
    echo "WARN: APK_KEY_ALIAS not set — cannot sign release with apksigner" >&2
  elif [ "$STORE_TYPE" != "PKCS11" ] && [ -z "$APK_KEYSTORE" ]; then
    echo "WARN: APK_KEYSTORE not set — cannot sign release" >&2
  else
    SIGNED_OUT="${SRC%.apk}-signed.apk"
    # If already gradle-signed, still re-align/verify via apksigner for a consistent artifact.
    INPUT_FOR_SIGN="$SRC"
    echo "==> Signing with apksigner (store_type=$STORE_TYPE alias=$APK_KEY_ALIAS)"
    # Passwords only via env to the child — never echo them
    export STORE_TYPE PKCS11_CFG
    if ! bash "$SCRIPT_DIR/sign_and_align.sh" \
        "$INPUT_FOR_SIGN" \
        "$SIGNED_OUT" \
        "${APK_KEYSTORE:-NONE}" \
        "$APK_KEY_ALIAS" \
        "${APK_STORE_PASS:-}"; then
      echo "ERROR: sign_and_align failed" >&2
      if [ "$REQUIRE_SIGNED" = "1" ]; then
        exit 3
      fi
    else
      SRC="$SIGNED_OUT"
      SIGNED=1
      SIGNER="apksigner"
    fi
  fi
fi

if [ "$BUILD_TYPE" = "release" ] && [ "$REQUIRE_SIGNED" = "1" ] && [ "$SIGNED" != "1" ]; then
  echo "ERROR: release APK is not signed and REQUIRE_SIGNED=1" >&2
  echo "       Set APK_KEYSTORE, APK_KEY_ALIAS, APK_STORE_PASS (or PKCS11) on the API host." >&2
  exit 3
fi

# Verify signature when tools are available
if [ "$SIGNED" = "1" ] && [ "$SIGNER" != "android-debug" ]; then
  ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  if [ -n "$ANDROID_SDK" ] && [ -d "$ANDROID_SDK/build-tools" ]; then
    BUILD_TOOLS_DIR="$(find "$ANDROID_SDK/build-tools" -maxdepth 1 -mindepth 1 2>/dev/null | sort -V | tail -n 1 || true)"
    if [ -n "$BUILD_TOOLS_DIR" ] && [ -x "$BUILD_TOOLS_DIR/apksigner" ]; then
      echo "==> Verifying APK signature"
      "$BUILD_TOOLS_DIR/apksigner" verify --verbose "$SRC" || {
        echo "ERROR: apksigner verify failed" >&2
        exit 4
      }
    fi
  fi
fi

SAFE_ID="$(printf '%s' "$BUILD_ID" | tr -cd '[:alnum:]._-')"
DEST_NAME="agent-${SAFE_ID}-${BUILD_TYPE}.apk"
SHA256="$(sha256sum "$SRC" | awk '{print $1}')"

if [ -n "$OUT_DIR" ]; then
  mkdir -p "$OUT_DIR"
  OUT_APK_PATH="$OUT_DIR/$DEST_NAME"
  META_OUT_PATH="${OUT_APK_PATH}.json"
  cp -f "$SRC" "$OUT_APK_PATH"

  BUILD_ID="$BUILD_ID" \
  BUILD_TYPE="$BUILD_TYPE" \
  APPLICATION_ID="$APPLICATION_ID" \
  SERVER_URL="$SERVER_URL" \
  APP_NAME="$APP_NAME" \
  VERSION_NAME="$VERSION_NAME" \
  VERSION_CODE="$VERSION_CODE" \
  OUT_APK_PATH="$OUT_APK_PATH" \
  META_OUT_PATH="$META_OUT_PATH" \
  SHA256="$SHA256" \
  SIGNED="$SIGNED" \
  SIGNER="$SIGNER" \
  python3 - <<'PY'
import json
import os

meta = {
    "build_id": os.environ["BUILD_ID"],
    "build_type": os.environ["BUILD_TYPE"],
    "application_id": os.environ["APPLICATION_ID"],
    "server_url": os.environ["SERVER_URL"],
    "app_name": os.environ["APP_NAME"],
    "version_name": os.environ["VERSION_NAME"],
    "version_code": int(os.environ["VERSION_CODE"], 10),
    "apk_path": os.environ["OUT_APK_PATH"],
    "sha256": os.environ["SHA256"],
    "signed": bool(int(os.environ["SIGNED"], 10)),
    "signer": os.environ["SIGNER"],
}

with open(os.environ["META_OUT_PATH"], "w", encoding="utf-8") as f:
    json.dump(meta, f, indent=2)

print(json.dumps(meta))
PY

  echo "Built: $OUT_APK_PATH (signed=$SIGNED signer=$SIGNER)"
  echo "$OUT_APK_PATH"
else
  echo "Built: $SRC (signed=$SIGNED signer=$SIGNER)"
  echo "$SRC"
fi
