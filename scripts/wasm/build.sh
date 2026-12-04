#!/bin/sh
# scripts/wasm/build.sh — concflow.c → src/world/concflow.wasm.js (the module's bytes, base64). Needs clang with the wasm32 target and wasm-ld.
set -e
cd "$(dirname "$0")"
clang --target=wasm32 -O2 -ffp-contract=off -fno-fast-math -nostdlib -Wl,--no-entry -Wl,--export-dynamic -Wl,--import-memory -Wl,--allow-undefined -o /tmp/concflow.wasm concflow.c
B=$(base64 -w0 /tmp/concflow.wasm)
printf '%s\n%s\n' "// Built by scripts/wasm/build.sh from scripts/wasm/concflow.c — do not edit." "export const CONCFLOW_WASM = '$B';" > ../../src/world/concflow.wasm.js
ls -l /tmp/concflow.wasm
