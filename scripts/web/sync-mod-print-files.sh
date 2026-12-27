#!/usr/bin/env bash
# Copy mod printable meshes into web/customise/<mod>/files/ for GitHub Pages.
# Usage: from repo root — ./scripts/web/sync-mod-print-files.sh [bell-button|lcd-cabinet|microphone|magnetic-hats]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# id|src under repo|out under repo|space-separated part names
MODS=(
  "bell-button|mods/bell_button/3d_models/parts/all|web/customise/bell-button/files|Base Bell Button ButtonPocket Clamp CableTunnel ActionEmblem"
  "lcd-cabinet|mods/lcd_cabinet/3d_models/parts/all|web/customise/lcd-cabinet/files|DisplayCase DisplayCover CabinetBody CabinetBottom CabinetTop CabinetTopPad Header CabinetEmblem Binder Papers Bin Printer Drawer"
  "microphone|mods/ptt_microphone/3d_models/parts/all|web/customise/microphone/files|Base TopCover MicFront MicBack Ring Button Clamp"
  "magnetic-hats|mods/magnetic_hats/3d_models/parts/all|web/customise/magnetic-hats/files|TopHat_Base TopHat_Strap SantaHat_Base SantaHat_Trim MinerHelmet_Base MinerHelmet_Light"
)

# Shop-supported servos for MagneticHat. HD-1370A stays a GitHub-folder download.
MAGNETIC_HAT_SERVOS=(sg90 fs0307 es9051)

usage() {
  echo "usage: $0 [bell-button|lcd-cabinet|microphone|magnetic-hats]" >&2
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

sync_magnetic_hat_covers() {
  local src_root="${ROOT}/mods/magnetic_hats/3d_models/parts"
  local out_root="${ROOT}/web/customise/magnetic-hats/files"
  local servo fmt src file base stem dest
  local missing=()
  local extra=()
  local count=0

  if [[ ! -d "${out_root}" ]]; then
    echo "missing magnetic-hats output dir ${out_root}" >&2
    exit 1
  fi

  for servo in "${MAGNETIC_HAT_SERVOS[@]}"; do
    for fmt in 3mf stl; do
      src="${src_root}/${servo}/${fmt}"
      if [[ ! -d "${src}" ]]; then
        echo "missing source dir ${src}" >&2
        exit 1
      fi
      while IFS= read -r -d '' file; do
        base="$(basename "${file}")"
        stem="${base%.*}"
        if [[ "${stem}" != "MagneticHat" ]]; then
          extra+=("magnetic-hats: ${servo}/${fmt}/${base}")
        fi
      done < <(find "${src}" -maxdepth 1 -type f -name "*.${fmt}" -print0)
    done
  done

  if ((${#extra[@]})); then
    echo "unexpected magnetic-hats print files:" >&2
    for file in "${extra[@]}"; do
      echo "  ${file}" >&2
    done
    exit 1
  fi

  for servo in "${MAGNETIC_HAT_SERVOS[@]}"; do
    for fmt in 3mf stl; do
      dest="${src_root}/${servo}/${fmt}/MagneticHat.${fmt}"
      if [[ ! -f "${dest}" || ! -s "${dest}" ]]; then
        missing+=("${servo}/MagneticHat.${fmt}")
      fi
    done
  done
  if ((${#missing[@]})); then
    echo "missing magnetic-hats print files:" >&2
    for dest in "${missing[@]}"; do
      echo "  ${dest}" >&2
    done
    exit 1
  fi

  for servo in "${MAGNETIC_HAT_SERVOS[@]}"; do
    mkdir -p "${out_root}/${servo}"
    for fmt in 3mf stl; do
      cp -f "${src_root}/${servo}/${fmt}/MagneticHat.${fmt}" "${out_root}/${servo}/MagneticHat.${fmt}"
      count=$((count + 1))
    done
  done

  echo "synced magnetic-hats covers: ${count} files"
}

want="${1:-}"
if [[ -n "${want}" && "${want}" != "bell-button" && "${want}" != "lcd-cabinet" && "${want}" != "microphone" && "${want}" != "magnetic-hats" ]]; then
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
  if [[ "${id}" == "magnetic-hats" ]]; then
    sync_magnetic_hat_covers
  fi
done

if ((found == 0)); then
  usage
  exit 1
fi
