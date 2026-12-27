#!/usr/bin/env bash
# Copy the letterless emblem blank into web/customise/emblem/ for GitHub Pages.
# Canonical source stays 3d_models/emblem/EmblemBlank.stl.
# Usage: from repo root — ./scripts/web/sync-emblem-blank.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="${ROOT}/3d_models/emblem/EmblemBlank.stl"
DEST_DIR="${ROOT}/web/customise/emblem"
DEST="${DEST_DIR}/EmblemBlank.stl"

if [[ ! -f "${SRC}" ]] || [[ ! -s "${SRC}" ]]; then
  echo "missing or empty ${SRC}" >&2
  exit 1
fi

mkdir -p "${DEST_DIR}"
cp -f "${SRC}" "${DEST}"

if [[ ! -s "${DEST}" ]]; then
  echo "missing or empty ${DEST}" >&2
  exit 1
fi

echo "synced emblem blank: $(wc -c < "${DEST}" | tr -d ' ') bytes"
