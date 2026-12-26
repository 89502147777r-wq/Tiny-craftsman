# The narration with its strain kept (docs/formula-svodnaya.md, 1е): python voice-join2.py <dir> '<json>'  dir holds 01v.wav…; json: {"tempo":1.2,"pause":0.2,"lines":{"4":{"t":1.1,"g":-2,"p":0.4}}}
# t tempo, g loudness against the middle (dB), p the pause after the line. Long silences inside a line are cut to 0.34 s. -> voice.wav, lines.json
import subprocess,sys,json,glob,numpy as np,soundfile as sf
D=sys.argv[1];O=json.loads(sys.argv[2]);out=[];t=0;st=[]
S="silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=stop_periods=-1:stop_duration=0.36:stop_threshold=-38dB:stop_silence=0.34,atempo=%s,loudnorm=I=-18:TP=-2:LRA=11,aresample=48000"
for i in range(1,len(glob.glob(D+'/[0-9][0-9]v.wav'))+1):
    o=O['lines'].get(str(i),{});subprocess.run(['ffmpeg','-y','-v','error','-i',f'{D}/{i:02d}v.wav','-af',S%o.get('t',O['tempo']),'-ac','1',D+'/_l.wav'],check=True)
    a,_=sf.read(D+'/_l.wav');a=a*10**(o.get('g',0)/20);n=int(.008*48000);a[:n]*=np.linspace(0,1,n);a[-n:]*=np.linspace(1,0,n)
    st.append([round(t,3),round(t+len(a)/48000,3)]);p=o.get('p',O['pause']);out+=[a,np.zeros(int(p*48000))];t+=len(a)/48000+p
v=np.concatenate(out);v*=min(1,.95/abs(v).max());sf.write(D+'/voice.wav',v,48000);json.dump(st,open(D+'/lines.json','w'))
for i,(a,b) in enumerate(st,1): print(i,a,b,round(b-a,2))
print('total',round(t,2))
