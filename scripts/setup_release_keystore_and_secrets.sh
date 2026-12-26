#!/usr/bin/env bash
# Sajjat Ai — Local Release Keystore & GitHub Actions Secrets Setup Helper
#
# Run this script on YOUR LOCAL COMPUTER (where JDK 17+ / keytool is installed).
# Never commit the generated .jks keystore or base64 file into Git.
#
# Usage:
#   ./scripts/setup_release_keystore_and_secrets.sh
#   ./scripts/setup_release_keystore_and_secrets.sh --push-github <owner/repo>
#   ./scripts/setup_release_keystore_and_secrets.sh --keystore /path/to/sajjat-release.jks --alias sajjat-ai-release

set -euo pipefail

SECRETS_DIR="$HOME/.sajjat-ai-secrets"
KEYSTORE_PATH="$SECRETS_DIR/sajjat-release.jks"
KEY_ALIAS="sajjat-ai-release"
GITHUB_REPO=""
TMP_B64=""

cleanup() {
  if [ -n "$TMP_B64" ] && [ -f "$TMP_B64" ]; then
    rm -f "$TMP_B64"
  fi
}
trap cleanup EXIT

while [ $# -gt 0 ]; do
  case "$1" in
    --keystore)
      KEYSTORE_PATH="${2:?Missing value for --keystore}"
      shift 2
      ;;
    --alias)
      KEY_ALIAS="${2:?Missing value for --alias}"
      shift 2
      ;;
    --push-github)
      GITHUB_REPO="${2:?Missing value for --push-github}"
      shift 2
      ;;
    *)
      echo "Unknown option: $1"
      exit 1
      ;;
  esac
done

command -v keytool >/dev/null 2>&1 || {
  echo "[Error] 'keytool' not found. Install JDK 17+ on your computer first."
  exit 1
}

mkdir -p "$(dirname "$KEYSTORE_PATH")"
chmod 700 "$(dirname "$KEYSTORE_PATH")"

if [ ! -f "$KEYSTORE_PATH" ]; then
  echo "[Setup] Creating new Release Keystore at: $KEYSTORE_PATH"
  echo "[Setup] Keep this file and its password backed up safely OFFLINE!"
  read -r -s -p "Enter new Store Password (min 6 chars): " STORE_PASS
  echo
  read -r -s -p "Confirm Store Password: " STORE_PASS_CONFIRM
  echo
  if [ "$STORE_PASS" != "$STORE_PASS_CONFIRM" ] || [ "${#STORE_PASS}" -lt 6 ]; then
    echo "[Error] Passwords do not match or are shorter than 6 characters."
    exit 1
  fi
  read -r -s -p "Enter Key Password (press Enter to reuse Store Password): " KEY_PASS
  echo
  [ -n "$KEY_PASS" ] || KEY_PASS="$STORE_PASS"

  keytool -genkeypair -v \
    -keystore "$KEYSTORE_PATH" \
    -storetype JKS \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -alias "$KEY_ALIAS" \
    -storepass "$STORE_PASS" \
    -keypass "$KEY_PASS"
else
  echo "[Setup] Using existing Keystore: $KEYSTORE_PATH"
  read -r -s -p "Enter Store Password: " STORE_PASS
  echo
  read -r -s -p "Enter Key Password (press Enter to reuse Store Password): " KEY_PASS
  echo
  [ -n "$KEY_PASS" ] || KEY_PASS="$STORE_PASS"
fi

chmod 600 "$KEYSTORE_PATH"

CERT_SHA256="$(
  keytool -list -v -keystore "$KEYSTORE_PATH" -storepass "$STORE_PASS" -alias "$KEY_ALIAS" 2>/dev/null \
    | grep -m1 "SHA256:" \
    | sed 's/.*SHA256:[[:space:]]*//' \
    | tr -d ':' \
    | tr '[:lower:]' '[:upper:]'
)"

if [ -z "$CERT_SHA256" ]; then
  echo "[Error] Could not extract SHA-256 fingerprint. Verify password and alias '$KEY_ALIAS'."
  exit 1
fi

TMP_B64="$(mktemp)"
chmod 600 "$TMP_B64"
if base64 --help 2>&1 | grep -q -- '-w'; then
  base64 -w 0 "$KEYSTORE_PATH" > "$TMP_B64"
else
  base64 < "$KEYSTORE_PATH" | tr -d '\n' > "$TMP_B64"
fi

echo
echo "=========================================================="
echo "Sajjat Ai Release Keystore Verified"
echo "Keystore Path : $KEYSTORE_PATH"
echo "Key Alias     : $KEY_ALIAS"
echo "SHA-256 Cert  : $CERT_SHA256"
echo "=========================================================="

if [ -n "$GITHUB_REPO" ]; then
  command -v gh >/dev/null 2>&1 || {
    echo "[Error] GitHub CLI ('gh') is required for --push-github."
    exit 1
  }
  echo "[GitHub] Uploading Actions secrets to $GITHUB_REPO ..."
  gh secret set RELEASE_KEYSTORE_BASE64 --repo "$GITHUB_REPO" < "$TMP_B64"
  printf '%s' "$STORE_PASS" | gh secret set SIGNING_STORE_PASSWORD --repo "$GITHUB_REPO"
  printf '%s' "$KEY_ALIAS" | gh secret set SIGNING_KEY_ALIAS --repo "$GITHUB_REPO"
  printf '%s' "$KEY_PASS" | gh secret set SIGNING_KEY_PASSWORD --repo "$GITHUB_REPO"
  printf '%s' "$CERT_SHA256" | gh secret set RELEASE_CERT_SHA256 --repo "$GITHUB_REPO"
  echo "[GitHub] Done! 5 signing secrets uploaded. Temporary base64 file will be deleted."
  echo "[Next] After your first verified CI build, optionally add EXPECTED_RESOURCES_ARSC_SHA256 from resources_arsc_manifest.json."
else
  echo
  echo "Manual GitHub Secrets checklist (Settings -> Secrets and variables -> Actions):"
  echo "  1. RELEASE_KEYSTORE_BASE64  -> base64 output of $KEYSTORE_PATH"
  echo "  2. SIGNING_STORE_PASSWORD   -> (your store password)"
  echo "  3. SIGNING_KEY_ALIAS        -> $KEY_ALIAS"
  echo "  4. SIGNING_KEY_PASSWORD     -> (your key password)"
  echo "  5. RELEASE_CERT_SHA256      -> $CERT_SHA256"
  echo "  6. EXPECTED_RESOURCES_ARSC_SHA256 -> (optional; pin after first verified build)"
  echo
  echo "Or re-run with: $0 --keystore \"$KEYSTORE_PATH\" --alias \"$KEY_ALIAS\" --push-github owner/repo"
fi
