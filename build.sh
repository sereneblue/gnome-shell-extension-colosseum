#!/bin/bash
set -euo pipefail

# --- release metadata -------------------------------------------------------
VERSION_NUMBER_45=49
VERSION_NUMBER_PRE45=48

UUID="colosseum@sereneblue"
NAME="Colosseum"
DESCRIPTION="View live scores for your favorite sports teams."
URL="https://github.com/sereneblue/gnome-shell-extension-colosseum"
SHELL_VERSIONS_PRE45="40 41 42 43 44"
SHELL_VERSIONS_45="45 46 47 48 49 50 51"
# ----------------------------------------------------------------------------

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
WORK_DIR=$(mktemp -d -p "$DIR")

function cleanup {
  rm -rf "$WORK_DIR"
  echo "Deleted temp working directory $WORK_DIR"
}

if [[ ! "$WORK_DIR" || ! -d "$WORK_DIR" ]]; then
  echo "Could not create temp dir"
  exit 1
fi

trap cleanup EXIT

usage() {
  cat <<EOF
Usage: $0 [VERSION] [MODE]

VERSION  GNOME Shell version target to package:
           45       GNOME Shell 45+ (default)
           pre45    GNOME Shell 40-44

MODE     Package destination:
           manual   Install-by-hand zip; includes the compiled schema (default)
           release  extensions.gnome.org submission; for 45 the compiled schema
                    is excluded (compiled on install); pre45 keeps it included

EOF
}

VERSION="${1:-45}"
MODE="${2:-manual}"

if [[ "$VERSION" != "45" && "$VERSION" != "pre45" ]]; then
  echo "Unknown version: '$VERSION'" >&2
  usage
  exit 1
fi

if [[ "$MODE" != "manual" && "$MODE" != "release" ]]; then
  echo "Unknown mode: '$MODE'" >&2
  usage
  exit 1
fi

cp -r colosseum@sereneblue/* $WORK_DIR
cp -r "versions/$VERSION"/* $WORK_DIR

version_number="$VERSION_NUMBER_45"
shell_versions="$SHELL_VERSIONS_45"
if [[ "$VERSION" = "pre45" ]]; then
  version_number="$VERSION_NUMBER_PRE45"
  shell_versions="$SHELL_VERSIONS_PRE45"
fi
json_shell_versions=$(printf '"%s", ' $shell_versions)
json_shell_versions="[${json_shell_versions%, }]"

cat > "$WORK_DIR/metadata.json" <<EOF
{
  "name": "$NAME",
  "description": "$DESCRIPTION",
  "url": "$URL",
  "uuid": "$UUID",
  "version": $version_number,
  "shell-version": $json_shell_versions
}
EOF

pushd $WORK_DIR >/dev/null

if [[ $VERSION = "45" ]]; then
  for ui in prefs league-row tournament-row; do
    mv "ui/${ui}_adw.ui" "ui/${ui}.ui"
  done
else
  rm ui/*_adw.ui
  # Downgrade const.js from ESM to a legacy GJS script module.
  sed -i -e 's/^export const /var /' ./const.js
fi

if command -v glib-compile-schemas &>/dev/null; then
  glib-compile-schemas ./schemas || {
    echo "Failed to compile schemas" >&2
    exit 1
  }
else
  echo "glib-compile-schemas not found; using committed gschemas.compiled" >&2
fi

OUTPUT="colosseum_${VERSION}"
if [[ $MODE = "release" ]]; then
  OUTPUT="${OUTPUT}_release"
fi

ZIP=(-r "../${OUTPUT}.zip" .)
if [[ $VERSION = "45" && $MODE = "release" ]]; then
  ZIP+=(-x "schemas/gschemas.compiled")
fi

zip "${ZIP[@]}" >/dev/null

popd >/dev/null

echo "Built ${DIR}/${OUTPUT}.zip ($MODE, shell version $version_number)"
