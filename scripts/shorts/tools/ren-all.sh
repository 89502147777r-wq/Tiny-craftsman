#!/bin/bash
# ren-all.sh <film> <NEW empty dir> <frames>: the whole film, 4 browsers at once, in the background (60-80 min for 2150 frames)
mkdir -p "$2"; [ -z "$(ls -A "$2")" ] || { echo "not empty: old frames would be taken as ready"; exit 1; }
H=$(cd "$(dirname "$0")" && pwd); for a in $(seq 0 90 $(($3-1))); do b=$((a+90)); echo "$1 $2 $a $((b<$3?b:$3))"; done | xargs -P 4 -L 1 bash "$H/ren.sh"
