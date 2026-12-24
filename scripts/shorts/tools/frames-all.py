# every frame of a film, 288 to a sheet: python3 frames-all.py NAME (NAME.mp4 here) -> NAME-00.jpg ...; needs numpy, pillow
import sys,subprocess,numpy as np
from PIL import Image,ImageDraw
v=sys.argv[1];W,H=88,156;C,R=24,12
F=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',v+'.mp4','-vf',f'scale={W}:{H}','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout,np.uint8).reshape(-1,H,W,3)
k=0
for i in range(0,len(F),C*R):
  s=Image.new('RGB',(C*W,R*(H+10)));d=ImageDraw.Draw(s)
  for j in range(i,min(i+C*R,len(F))):
    x,y=(j-i)%C*W,(j-i)//C*(H+10);s.paste(Image.fromarray(F[j]),(x,y+10))
    if (j-i)%6==0:d.text((x+1,y-1),'%.1f'%(j/30),fill='yellow')
  s.save(f'{v}-{k:02d}.jpg',quality=82);k+=1
print(v,len(F),k)
