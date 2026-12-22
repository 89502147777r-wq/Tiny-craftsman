# joins narrate.py lines (p1/01v.wav ... 08v.wav) into one track, -14 LUFS, 8 % faster; the pause after line 6 is for the crack sound
I="";F="";C="";for i in 1 2 3 4 5 6 7 8; do k=$((i-1)); I="$I -i p1/0${i}v.wav"; P=0.3; [ $i = 6 ] && P=1.2
F="$F[$k]silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-42dB:stop_silence=0.45,atempo=1.08,loudnorm=I=-16:TP=-1.5,aresample=44100,apad=pad_dur=$P[a$k];"; C="$C[a$k]"; done
ffmpeg -y -loglevel error $I -filter_complex "$F${C}concat=n=8:v=0:a=1,loudnorm=I=-14:TP=-1,aresample=44100" -b:a 192k pilot_golos.mp3; ffprobe -v error -show_entries format=duration -of csv=p=0 pilot_golos.mp3
