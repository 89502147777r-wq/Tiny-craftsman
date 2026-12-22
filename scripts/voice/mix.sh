#!/bin/bash
# joins narrate.py lines (<dir>/01v.wav ...) into <out.mp3>, -14 LUFS, 8 % faster.
# mix.sh <dir> <out.mp3> [line:pause ...]   - seconds of silence after a line (default 0.3), e.g. 1:1.0 7:0.9; prints each line's start
D=$1; O=$2; shift 2; T=$(mktemp -d); n=0; t=0; L=""
for f in "$D"/[0-9][0-9]v.wav; do n=$((n+1)); P=0.3; for a in "$@"; do [ "${a%%:*}" = $n ] && P=${a##*:}; done
S="silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse"
ffmpeg -y -loglevel error -i "$f" -af "$S,silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-42dB:stop_silence=0.4,atempo=1.08,loudnorm=I=-16:TP=-1.5,aresample=44100,apad=pad_dur=$P" $T/$n.wav
echo "$n starts $t"; t=$(python3 -c "print(round($t+$(ffprobe -v error -show_entries format=duration -of csv=p=0 $T/$n.wav),2))"); echo "file '$T/$n.wav'" >> $T/l; done
ffmpeg -y -loglevel error -f concat -safe 0 -i $T/l -af "loudnorm=I=-14:TP=-1,aresample=44100" -b:a 192k "$O"; echo "total $t"; rm -r $T
