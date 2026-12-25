#!/usr/bin/env bash
# Copy LCD cabinet printable meshes into web/customise/lcd-cabinet/files/ for GitHub Pages.
# Usage: from repo root — ./scripts/web/sync-lcd-cabinet-files.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC_ROOT="${ROOT}/mods/lcd_cabinet/3d_models/parts/all"
OUT_ROOT="${ROOT}/web/customise/lcd-cabinet/files"
PARTS=(DisplayCase DisplayCover CabinetBody CabinetBottom CabinetTop CabinetTopPad Header CabinetEmblem Binder Papers Bin Printer Drawer)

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
  echo "missing lcd-cabinet print files:" >&2
  for m in "${missing[@]}"; do
    echo "  ${m}" >&2
  done
  exit 1
fi

echo "synced lcd-cabinet: ${count} files"
echo "lcd-cabinet files ready under ${OUT_ROOT}"
