#!/usr/bin/env bash
# Copy mod printable meshes into web/customise/<mod>/files/ for GitHub Pages.
# Usage: from repo root — ./scripts/web/sync-mod-print-files.sh [bell-button|lcd-cabinet|microphone]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# id|src under repo|out under repo|space-separated part names
MODS=(
  "bell-button|mods/bell_button/3d_models/parts/all|web/customise/bell-button/files|Base Bell Button ButtonPocket Clamp CableTunnel ActionEmblem"
  "lcd-cabinet|mods/lcd_cabinet/3d_models/parts/all|web/customise/lcd-cabinet/files|DisplayCase DisplayCover CabinetBody CabinetBottom CabinetTop CabinetTopPad Header CabinetEmblem Binder Papers Bin Printer Drawer"
  "microphone|mods/ptt_microphone/3d_models/parts/all|web/customise/microphone/files|Base TopCover MicFront MicBack Ring Button Clamp"
)

usage() {
  echo "usage: $0 [bell-button|lcd-cabinet|microphone]" >&2
}

part_listed() {
  local want="$1"
  shift
  local part
  for part in "$@"; do
    if [[ "${part}" == "${want}" ]]; then
      return 0
    fi
  done
  return 1
}

sync_mod() {
  local id="$1"
  local src_rel="$2"
  local out_rel="$3"
  local parts_str="$4"
  local src_root="${ROOT}/${src_rel}"
  local out_root="${ROOT}/${out_rel}"
  # shellcheck disable=SC2206
  local parts=(${parts_str})
  local fmt src file base stem
  local missing=()
  local extra=()
  local part path count=0

  for fmt in 3mf stl; do
    src="${src_root}/${fmt}"
    if [[ ! -d "${src}" ]]; then
      echo "missing source dir ${src}" >&2
      exit 1
    fi
    while IFS= read -r -d '' file; do
      base="$(basename "${file}")"
      stem="${base%.*}"
      if ! part_listed "${stem}" "${parts[@]}"; then
        extra+=("${id}: ${fmt}/${base}")
      fi
    done < <(find "${src}" -maxdepth 1 -type f -name "*.${fmt}" -print0)
  done

  if ((${#extra[@]})); then
    echo "unexpected ${id} print files:" >&2
    for file in "${extra[@]}"; do
      echo "  ${file}" >&2
    done
    exit 1
  fi

  for part in "${parts[@]}"; do
    for fmt in 3mf stl; do
      path="${src_root}/${fmt}/${part}.${fmt}"
      if [[ ! -f "${path}" || ! -s "${path}" ]]; then
        missing+=("${part}.${fmt}")
      fi
    done
  done
  if ((${#missing[@]})); then
    echo "missing ${id} print files:" >&2
    for path in "${missing[@]}"; do
      echo "  ${path}" >&2
    done
    exit 1
  fi

  rm -rf "${out_root}"
  mkdir -p "${out_root}"

  for part in "${parts[@]}"; do
    for fmt in 3mf stl; do
      cp -f "${src_root}/${fmt}/${part}.${fmt}" "${out_root}/${part}.${fmt}"
      count=$((count + 1))
    done
  done

  echo "synced ${id}: ${count} files"
  echo "${id} files ready under ${out_root}"
}

want="${1:-}"
if [[ -n "${want}" && "${want}" != "bell-button" && "${want}" != "lcd-cabinet" && "${want}" != "microphone" ]]; then
  usage
  exit 1
fi
if [[ $# -gt 1 ]]; then
  usage
  exit 1
fi

found=0
for row in "${MODS[@]}"; do
  IFS='|' read -r id src_rel out_rel parts_str <<<"${row}"
  if [[ -n "${want}" && "${id}" != "${want}" ]]; then
    continue
  fi
  found=1
  sync_mod "${id}" "${src_rel}" "${out_rel}" "${parts_str}"
done

if ((found == 0)); then
  usage
  exit 1
fi
