#!/bin/bash
# final.sh frames_dir sound.wav out.mp4 count
set -e; G=${GRADE:-"curves=all='0/0.02 0.08/0.115 0.25/0.275 0.5/0.5 0.8/0.82 1/1',eq=saturation=1.16,colorbalance=rm=0.02:bm=-0.02"};   # GRADE: other colours for a night film
 n=$(ls $1/*.jpg | wc -l); [ $n = $4 ] || { echo "frames $n of $4"; exit 1; }
p=$((n/90*30)); T=$3.parts; mkdir -p $T
for k in 0 1 2; do a=$((k*p)); c=$p; [ $k = 2 ] && c=$((n-a)); ffmpeg -nostdin -y -v error -framerate 30 -start_number $a -i $1/f%04d.jpg -frames:v $c -vf "$G" -c:v libx264 -preset slow -crf 26 -maxrate 4M -bufsize 8M -pix_fmt yuv420p $T/$k.mp4 & done; wait
printf "file '%s'\n" 0.mp4 1.mp4 2.mp4 > $T/l.txt
ffmpeg -nostdin -y -v error -f concat -safe 0 -i $T/l.txt -i $2 -map 0:v -map 1:a -c:v copy -c:a aac -b:a 128k -shortest -movflags +faststart $3
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,duration -of csv=p=0 $3; ls -la $3
ffmpeg -nostdin -v info -i $3 -vf "scale=270:-1,blackdetect=d=0.03:pix_th=0.08,freezedetect=n=0.0005:d=0.4" -af ebur128=peak=true -f null - 2>&1 | grep -E "black_start|freeze_(start|dur)|I:  |Peak:" | tail -8
