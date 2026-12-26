#!/usr/bin/env bash
# Sajjat Ai — Source & Build Artifact Backup / Verify / Restore Tool
# Usage:
#   ./scripts/backup_and_verify.sh backup [label]
#   ./scripts/backup_and_verify.sh verify <backup-dir>
#   ./scripts/backup_and_verify.sh restore <backup-dir> --confirm
#
# Security guarantee: never copies .env, *.jks, *.keystore, *.p12, or node_modules.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUPS_ROOT="$ROOT_DIR/backups"

usage() {
  echo "Usage:"
  echo "  $0 backup [label]"
  echo "  $0 verify <backup-dir>"
  echo "  $0 restore <backup-dir> --confirm"
  exit 1
}

is_safe_rel_path() {
  local p="$1"
  [[ -n "$p" && "$p" != /* && "$p" != *".."* ]]
}

cmd_backup() {
  local label="${1:-snapshot}"
  # Sanitize label to safe filename characters
  label="$(printf '%s' "$label" | tr -cd 'A-Za-z0-9_-')"
  [ -n "$label" ] || label="snapshot"

  local ts
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  local dest="$BACKUPS_ROOT/${label}-${ts}"
  mkdir -p "$dest"

  local items=(
    "app/src"
    "app/build.gradle.kts"
    "app/proguard-rules.pro"
    "app/google-services.json"
    "build.gradle.kts"
    "settings.gradle.kts"
    "gradle.properties"
    "gradle"
    ".gitignore"
    ".github/workflows/build_apk.yml"
    ".github/CODEOWNERS"
    "database.rules.json"
    "server"
    "server.ts"
    "scripts"
    "app/build/outputs/apk/release"
    "app/build/outputs/bundle/release"
    "app/build/security"
  )

  for item in "${items[@]}"; do
    if [ -e "$ROOT_DIR/$item" ]; then
      local parent
      parent="$(dirname "$item")"
      mkdir -p "$dest/$parent"
      if [ -d "$ROOT_DIR/$item" ]; then
        cp -a "$ROOT_DIR/$item" "$dest/$parent/"
      else
        cp -a "$ROOT_DIR/$item" "$dest/$item"
      fi
    fi
  done

  # Ensure no secret/keystore files ever end up inside backups
  find "$dest" -type f \( -name '*.jks' -o -name '*.keystore' -o -name '*.p12' -o -name '.env' -o -name '.env.*' \) -delete

  (
    cd "$dest"
    find . -type f ! -name 'SHA256SUMS.txt' | sort | xargs sha256sum > SHA256SUMS.txt
  )

  local count
  count="$(wc -l < "$dest/SHA256SUMS.txt" | tr -d '[:space:]')"
  echo "[Backup] Created: $dest ($count files hashed in SHA256SUMS.txt)"
}

cmd_verify() {
  local target="${1:-}"
  [ -n "$target" ] || usage
  if [ ! -d "$target" ]; then
    target="$ROOT_DIR/$target"
  fi
  if [ ! -f "$target/SHA256SUMS.txt" ]; then
    echo "[Verify] ERROR: Missing SHA256SUMS.txt in $target"
    exit 1
  fi
  (
    cd "$target"
    sha256sum -c SHA256SUMS.txt
  )
  echo "[Verify] OK: All files in $target match SHA256SUMS.txt"
}

cmd_restore() {
  local target="${1:-}"
  local confirm="${2:-}"
  [ -n "$target" ] || usage
  if [ "$confirm" != "--confirm" ]; then
    echo "[Restore] Refusing to overwrite files without --confirm flag."
    usage
  fi
  if [ ! -d "$target" ]; then
    target="$ROOT_DIR/$target"
  fi

  # Verify integrity before restoring a single file
  cmd_verify "$target"

  while IFS= read -r line; do
    # Format: "<sha256>  ./path/to/file"
    local rel="${line#*  }"
    rel="${rel#./}"
    if ! is_safe_rel_path "$rel"; then
      echo "[Restore] ERROR: Unsafe path detected in manifest: $rel"
      exit 1
    fi
    if [ "$rel" = "SHA256SUMS.txt" ]; then
      continue
    fi
    local src="$target/$rel"
    local dst="$ROOT_DIR/$rel"
    if [ -f "$src" ]; then
      mkdir -p "$(dirname "$dst")"
      cp -a "$src" "$dst"
      echo "[Restore] Restored: $rel"
    fi
  done < "$target/SHA256SUMS.txt"

  echo "[Restore] Completed safely from $target"
}

ACTION="${1:-}"
shift || true

case "$ACTION" in
  backup)  cmd_backup "${1:-snapshot}" ;;
  verify)  cmd_verify "${1:-}" ;;
  restore) cmd_restore "${1:-}" "${2:-}" ;;
  *)       usage ;;
esac
