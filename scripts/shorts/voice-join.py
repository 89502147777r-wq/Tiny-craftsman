# joins the lines: long silences cut to 0.36 s, tempo (1.22 since 2026-12-24, the owner's choice; the first nine films had 1.3 and 0.24 s), pauses -> m1/voice.wav + start of each line
import subprocess,sys,json,numpy as np,soundfile as sf
import glob
D=sys.argv[1];sp=float(sys.argv[2]);P=json.loads(sys.argv[3]);SP=json.loads(sys.argv[4]) if len(sys.argv)>4 else {};out=[];t=0;st=[]
S="silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=stop_periods=-1:stop_duration=0.4:stop_threshold=-38dB:stop_silence=0.36,atempo=TEMPO,loudnorm=I=-16:TP=-1.5,aresample=48000"
for i in range(1,len(glob.glob(D+'/[0-9][0-9]v.wav'))+1):
  subprocess.run(['ffmpeg','-y','-v','error','-i',D+f'/{i:02d}v.wav','-af',S.replace('TEMPO',str(SP.get(str(i),sp))),'-ac','1','/tmp/l.wav'],check=True)
  a,_=sf.read('/tmp/l.wav');st.append([round(t,3),round(t+len(a)/48000,3)]);p=P.get(str(i),0.2);out+= [a,np.zeros(int(p*48000))];t+=len(a)/48000+p
sf.write(D+'/voice.wav',np.concatenate(out),48000);json.dump(st,open(D+'/lines.json','w'));print(st,t)
