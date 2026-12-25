#!/usr/bin/env bash
# Copy bell-button printable meshes into web/customise/bell-button/files/ for GitHub Pages.
# Usage: from repo root — ./scripts/web/sync-bell-button-files.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC_ROOT="${ROOT}/mods/bell_button/3d_models/parts/all"
OUT_ROOT="${ROOT}/web/customise/bell-button/files"
PARTS=(Base Bell Button ButtonPocket Clamp CableTunnel ActionEmblem)

rm -rf "${OUT_ROOT}"
mkdir -p "${OUT_ROOT}"

count=0
for fmt in 3mf stl; do
  src="${SRC_ROOT}/${fmt}"
  if [[ ! -d "${src}" ]]; then
    echo "missing source dir ${src}" >&2
    exit 1
  fi
  while IFS= read -r -d '' file; do
    base="$(basename "${file}")"
    cp -f "${file}" "${OUT_ROOT}/${base}"
    count=$((count + 1))
  done < <(find "${src}" -maxdepth 1 -type f -name "*.${fmt}" -print0)
done

missing=()
for part in "${PARTS[@]}"; do
  for fmt in 3mf stl; do
    path="${OUT_ROOT}/${part}.${fmt}"
    if [[ ! -f "${path}" || ! -s "${path}" ]]; then
      missing+=("${part}.${fmt}")
    fi
  done
done
if ((${#missing[@]})); then
  echo "missing bell-button print files:" >&2
  for m in "${missing[@]}"; do
    echo "  ${m}" >&2
  done
  exit 1
fi

echo "synced bell-button: ${count} files"
echo "bell-button files ready under ${OUT_ROOT}"
