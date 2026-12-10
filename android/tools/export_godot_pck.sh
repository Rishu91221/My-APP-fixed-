#!/usr/bin/env bash
# Rebuild myapp_games.pck (requires Godot 4.3 on PATH or GODOT_BIN)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJ="$ROOT/app/src/main/assets/godot_project"
OUT="$ROOT/app/src/main/assets/myapp_games.pck"
GODOT_BIN="${GODOT_BIN:-godot}"
"$GODOT_BIN" --headless --path "$PROJ" --export-pack "Pack" "$OUT"
ls -la "$OUT"
