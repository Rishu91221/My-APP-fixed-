#!/usr/bin/env bash
# Production APK align + sign + verify (apksigner).
# Supports file keystores (JKS/PKCS12) and hardware tokens (PKCS11).
set -euo pipefail

if [ "$#" -lt 4 ]; then
  cat <<USAGE
Usage:
  $0 <input.apk> <out.apk> <keystore|NONE> <key_alias> [store_pass]

Examples:
  # Software keystore (CI / local)
  $0 app-release-unsigned.apk app-release.apk release.jks upload "\${STORE_PASS}"

  # Hardware-backed (YubiKey / HSM via PKCS11) — preferred for production:
  #   apksigner sign --ks NONE --ks-type PKCS11 --ks-key-alias <alias> \\
  #     --provider-class sun.security.pkcs11.SunPKCS11 \\
  #     --provider-arg /etc/pkcs11/yubikey.cfg ...

Environment:
  ANDROID_HOME / ANDROID_SDK_ROOT   required
  STORE_TYPE   JKS (default) | PKCS12 | PKCS11
  PKCS11_CFG   SunPKCS11 config when STORE_TYPE=PKCS11
  APK_KEY_PASS optional key password (defaults to store pass)
  V1_SIGNING   default true
  V2_SIGNING   default true
  V3_SIGNING   default true
USAGE
  exit 1
fi

INPUT_APK="$1"
OUTPUT_APK="$2"
KEYSTORE="$3"
KEY_ALIAS="$4"
STORE_PASS="${5:-}"
STORE_TYPE="${STORE_TYPE:-JKS}"
KEY_PASS="${APK_KEY_PASS:-${KEY_PASS:-$STORE_PASS}}"

ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$ANDROID_SDK" ]; then
  echo "ANDROID_HOME or ANDROID_SDK_ROOT must be set" >&2
  exit 1
fi

BUILD_TOOLS_DIR="$(find "$ANDROID_SDK/build-tools" -maxdepth 1 -mindepth 1 | sort -V | tail -n 1)"
if [ -z "$BUILD_TOOLS_DIR" ]; then
  echo "No Android build-tools found under $ANDROID_SDK" >&2
  exit 1
fi
ZIPALIGN="$BUILD_TOOLS_DIR/zipalign"
APKSIGNER="$BUILD_TOOLS_DIR/apksigner"

if [ ! -x "$ZIPALIGN" ] || [ ! -x "$APKSIGNER" ]; then
  echo "zipalign/apksigner missing in $BUILD_TOOLS_DIR" >&2
  exit 1
fi

if [ ! -f "$INPUT_APK" ]; then
  echo "Input APK not found: $INPUT_APK" >&2
  exit 1
fi

TMP_ALIGNED="${OUTPUT_APK}.aligned.tmp"
rm -f "$TMP_ALIGNED" "$OUTPUT_APK"

echo "  zipalign → $TMP_ALIGNED"
"$ZIPALIGN" -p -f 4 "$INPUT_APK" "$TMP_ALIGNED"

SIGN_ARGS=(
  sign
  --ks-key-alias "$KEY_ALIAS"
  --out "$OUTPUT_APK"
  --v1-signing-enabled "${V1_SIGNING:-true}"
  --v2-signing-enabled "${V2_SIGNING:-true}"
  --v3-signing-enabled "${V3_SIGNING:-true}"
)

if [ "$STORE_TYPE" = "PKCS11" ]; then
  SIGN_ARGS+=(--ks NONE --ks-type PKCS11)
  if [ -n "${PKCS11_CFG:-}" ]; then
    SIGN_ARGS+=(--provider-class sun.security.pkcs11.SunPKCS11 --provider-arg "$PKCS11_CFG")
  fi
else
  if [ ! -f "$KEYSTORE" ]; then
    echo "Keystore file not found: $KEYSTORE" >&2
    exit 1
  fi
  SIGN_ARGS+=(--ks "$KEYSTORE")
  if [ "$STORE_TYPE" = "PKCS12" ]; then
    SIGN_ARGS+=(--ks-type PKCS12)
  fi
fi

if [ -n "$STORE_PASS" ]; then
  SIGN_ARGS+=(--ks-pass "pass:$STORE_PASS")
fi
if [ -n "$KEY_PASS" ]; then
  SIGN_ARGS+=(--key-pass "pass:$KEY_PASS")
fi

echo "  apksigner sign (alias=$KEY_ALIAS type=$STORE_TYPE)"
"$APKSIGNER" "${SIGN_ARGS[@]}" "$TMP_ALIGNED"
rm -f "$TMP_ALIGNED"

echo "  apksigner verify"
"$APKSIGNER" verify --verbose --print-certs "$OUTPUT_APK"
echo "Signed and verified: $OUTPUT_APK"