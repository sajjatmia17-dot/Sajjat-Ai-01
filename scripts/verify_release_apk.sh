#!/usr/bin/env bash
# Sajjat Ai — Signed Release APK & resources.arsc Integrity Verifier
# Read-only verification tool: never modifies or deletes any byte inside the APK.
#
# Usage:
#   ./scripts/verify_release_apk.sh <path/to/app-release.apk> [expected_cert_sha256] [expected_arsc_sha256]

set -euo pipefail

APK_PATH="${1:-}"
EXPECTED_CERT="${2:-}"
EXPECTED_ARSC="${3:-}"

if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
  echo "Usage: $0 <path/to/app-release.apk> [expected_cert_sha256] [expected_arsc_sha256]"
  exit 1
fi

echo "[Verify] Inspecting APK: $APK_PATH"

# 1. Verify APK signature (v2/v3) with apksigner when available
ACTUAL_CERT=""
if command -v apksigner >/dev/null 2>&1; then
  VERIFY_OUT="$(apksigner verify --verbose --print-certs "$APK_PATH")"
  echo "$VERIFY_OUT"
  ACTUAL_CERT="$(printf '%s\n' "$VERIFY_OUT" | grep -m1 "certificate SHA-256 digest:" | sed 's/.*digest:[[:space:]]*//' | tr -d ':' | tr '[:lower:]' '[:upper:]' || true)"
else
  echo "[Warning] 'apksigner' not found in PATH — skipping cryptographic signature check."
fi

# 2. Compute APK SHA-256 and read-only resources.arsc SHA-256 via Python
python3 - "$APK_PATH" "$ACTUAL_CERT" "$EXPECTED_CERT" "$EXPECTED_ARSC" <<'PY'
import hashlib, json, sys, zipfile

apk_path, actual_cert, expected_cert, expected_arsc = sys.argv[1:5]

def norm_hex(s: str) -> str:
    return s.replace(":", "").strip().upper()

# APK SHA-256
h_apk = hashlib.sha256()
with open(apk_path, "rb") as f:
    for chunk in iter(lambda: f.read(65536), b""):
        h_apk.update(chunk)
apk_sha256 = h_apk.hexdigest()

# Read-only resources.arsc SHA-256
with zipfile.ZipFile(apk_path, "r") as zf:
    if "resources.arsc" not in zf.namelist():
        print("[ERROR] resources.arsc missing from APK!")
        sys.exit(2)
    info = zf.getinfo("resources.arsc")
    h_arsc = hashlib.sha256()
    with zf.open(info, "r") as rf:
        for chunk in iter(lambda: rf.read(65536), b""):
            h_arsc.update(chunk)
    arsc_sha256 = h_arsc.hexdigest()
    arsc_size = info.file_size

cert_ok = None
if expected_cert:
    if not actual_cert:
        print("[ERROR] Expected certificate hash provided, but apksigner did not return a cert digest.")
        sys.exit(3)
    cert_ok = norm_hex(actual_cert) == norm_hex(expected_cert)
    if not cert_ok:
        print(f"[ERROR] CERT MISMATCH! expected={norm_hex(expected_cert)} actual={norm_hex(actual_cert)}")
        sys.exit(4)

arsc_ok = None
if expected_arsc:
    arsc_ok = arsc_sha256.lower() == expected_arsc.strip().lower()
    if not arsc_ok:
        print(f"[ERROR] resources.arsc MISMATCH! expected={expected_arsc.strip().lower()} actual={arsc_sha256}")
        sys.exit(5)

report = {
    "packageName": "com.sajjat.ai",
    "apkPath": apk_path,
    "apkSha256": apk_sha256,
    "resourcesArscSha256": arsc_sha256,
    "resourcesArscSizeBytes": arsc_size,
    "signerCertSha256": actual_cert or None,
    "certMatch": cert_ok,
    "resourcesArscMatch": arsc_ok,
}
print(json.dumps(report, indent=2))
PY

echo "[Verify] OK: APK & resources.arsc read-only verification completed."
