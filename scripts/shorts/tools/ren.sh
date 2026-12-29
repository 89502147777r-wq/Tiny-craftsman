#!/bin/bash
# ren.sh <film> <dir> <from> <to>: the frames of a range at full size, started again if the browser gives up (ready frames are skipped)
cd "$(dirname "$0")/../../.."; for k in 1 2 3 4 5 6; do FILM=$1 DPR=3 node scripts/shorts/render.mjs frames $2 $3 $4 && break; sleep 3; done
