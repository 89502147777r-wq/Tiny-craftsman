# fin.sh <film> <frames dir> <voice.wav> <out.mp4> "<grade>" [mix script]: sound, mp4, jumps, sheets. PY = python with numpy and soundfile
T=$(cd "$(dirname "$0")" && pwd); n=$(ls "$2" | wc -l); echo frames $n
${PY:-python3} "$T/../${6:-bunkers-mix.py}" "$1" "$3" "$2.wav" 2>&1 | grep -v Parsed
ffmpeg -y -v error -framerate 30 -i "$2/f%04d.jpg" -i "$2.wav" -vf "$5,colorbalance=rm=0.02:bm=-0.02,format=yuv420p" -c:v libx264 -preset slow -crf 26 -maxrate 4M -bufsize 8M -c:a aac -b:a 128k -shortest -movflags +faststart "$4"
ls -la "$4"; ffprobe -v error -show_entries stream=width,height,nb_frames,duration -of csv "$4"; python3 "$T/jump.py" "$2"; python3 "$T/sheets.py" "$2" "$2s" 16 7 118 1 | cut -c1-200
