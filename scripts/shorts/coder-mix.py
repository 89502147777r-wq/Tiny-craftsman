# The sound of the programmer film: python3 scripts/shorts/coder-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/coder/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[18][1]+.55;N=int(DUR*SR)
def at(n,w,k=0):
  import re
  x=[a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w];return x[k]
def rd(f):
  b=subprocess.run(['ffmpeg','-v','error','-i',A+f+'.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout;return np.frombuffer(b,np.float32).copy()
fx=np.zeros(N+SR*4)
def put(x,t,db=0,rate=1,ln=None,fi=.01,fo=.05,ss=0,peak=True):
  x=x[int(ss*SR):]
  if rate!=1:x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
  if ln:
    n=int(ln*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]
  x=x.copy();
  if peak:x/=max(1e-6,np.abs(x).max())
  a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=int(t*SR);x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
g=rd;r=np.random.RandomState(3)
# the same times as in film.js
P0=at(3,'pastes');N9=at(3,'nine');P9=[at(2,'bored')-.14]+[P0+.42+(N9+.62-P0-.42)*(i/8)**.8 for i in range(1,9)];PP=at(5,'pastes');PT=[PP-.05+(L[6][0]-.15-PP)*((i-1)/8) for i in range(1,9)]
EX=[at(11,'another')+.25,at(11,'paste')+.08,at(11,'paste',1)+.08,at(11,'now')+.1];SK=[(at(10,'sinks')-.45,at(10,'mud')+.15),(at(11,'top')+.12,at(11,'top')+.42),(at(11,'sink'),at(11,'sink')+.45),(at(11,'sink',1),at(11,'sink',1)+.45)];DR=at(8,'drops')+.34;CR=DR+.02;RN=at(10,'rains');U=[at(12,'undo',k) for k in range(3)]
key=lambda t,db=-13:(put(g('tap-0'),t,db,rate=1.5,ln=.09),put(g('gate_latch-1'),t+.01,db-8,rate=2.4,ln=.06))
def pop(t,f=520,db=-19):   # a pasted copy: a short rising blip
  n=int(.11*SR);x=np.sin(2*np.pi*np.cumsum(np.linspace(f,f*1.7,n))/SR)*np.exp(-np.arange(n)/SR*28);put(x,t,db,fi=.002,fo=.03)
# birds in the fair weather, wind and rain in the bad
put(g('birds-0'),0,-27,ln=at(8,'walls'),fi=.1,fo=1);put(g('birds-1'),L[16][0]-.2,-25,ln=DUR-L[16][0]+.2,fi=.4,fo=.1);put(g('wind-0'),at(4,'finds'),-22,ln=1.9,fi=.3,fo=.4);put(g('wind-0'),at(8,'crack'),-22,ln=at(13,'page')-at(8,'crack'),fi=1,fo=.6)
put(g('rain-0'),RN-.1,-17,ln=L[12][0]-RN,fi=.4,fo=.6);put(g('rain-0'),L[12][0]-.4,-21,ln=at(13,'page')+.6-L[12][0],fi=.3,fo=.6);put(g('thunder-0'),RN-.18,-8,ln=2.6,fo=1);put(g('thunder-1'),U[1]+.2,-13,ln=2.2,fo=1)
# the office wall goes, the helmet comes down
put(g('plank-0'),at(1,'build')-.05,-11);put(g('sheet-0'),at(1,'build')+.05,-15,ln=.7,fo=.4);put(g('lid-0'),at(1,'house'),-8,rate=.8,ln=.35,fo=.2)
put(g('paper-0'),at(2,'skips')+.05,-13,ln=.5,fo=.2);put(g('thud-0'),at(2,'plans')+.28,-13,rate=1.5)
[put(g('block-%d'%(i%3)),at(2,'builds')-.05+.2*i,-8+i*.4) for i in range(5)]
key(at(3,'copies')+.02);key(P0+.02)
for i,t in enumerate(P9):pop(t,380+45*i,-17);put(g('block-%d'%(i%5)),t+.14,-10,rate=.8);put(g('thud-0'),t+.14,-13,rate=.85)
put(g('door-0'),at(4,'finds')-.4,-12);put(g('creak-0'),at(4,'finds')-.35,-17,ln=.7,fo=.3);put(g('debris-3'),at(4,'sixth')+.05,-19,ln=.6,fo=.3)
key(at(5,'copies')+.1);pop(at(5,'copies')+.12,600);key(PP)
for i,t in enumerate(PT):pop(t,420+40*i,-18);put(g('stone-%d'%(i%4)),t+.12,-12,rate=.85,ln=.4,fo=.2)
put(g('creak-0'),at(6,'hang')+.1,-14,rate=.6,ln=1.4,fi=.2,fo=.5);put(g('creak-1'),at(6,'starts'),-10,rate=.55,ln=1.3,fi=.1,fo=.4);put(g('quake-0'),at(6,'starts')-.1,-14,ln=1.5,fi=.3,fo=.5);put(g('pot-0'),at(6,'starts')+1.5,-19,ln=.4,fo=.2)
key(at(7,'grabs')+.08);put(g('creak-1'),at(7,'straightens')-.05,-11,rate=.75,ln=at(7,'picture')-at(7,'straightens')+.3,fo=.3);pop(at(7,'picture')+.3,760,-15)
put(g('gravel_pour-0'),at(8,'underneath'),-22,ln=.9,fo=.4);put(g('collapse-0'),DR-.03,-5,ln=1.6,fo=.9);put(g('thud-0'),DR,-3,rate=.5);put(g('quake-1'),DR,-11,ln=1.3,fo=.7)
for i in range(9):put(g('snap-%d'%(i%2)),CR+i*.09,-13-3*r.rand(),rate=.8+.5*r.rand(),ln=.25,fo=.15);put(g('stone-%d'%(i%4)),CR+.05+i*.1,-17,rate=1.3,ln=.2,fo=.1)
key(at(9,'pastes'));
for i in range(9):t=at(9,'pastes')+.12+i*(at(9,'no')-.1-at(9,'pastes'))/10;pop(t,400+40*i,-19);put(g('block-%d'%(i%5)),t+.18,-12)
put(g('creak-0'),at(10,'heavier')-.1,-13,rate=.5,ln=1.1,fi=.1,fo=.4)
for a,b in SK:put(g('concrete_splat-%d'%(int(a*10)%2)),a+.03,-9,rate=.65);put(g('quake-0'),a,-11,ln=b-a+.35,fi=.05,fo=.3);put(g('soil_dump-%d'%(int(a*7)%4)),a+.05,-14,ln=b-a+.4,fo=.3)
for i,t in enumerate(EX):
  if i<3:key(t)
  pop(t,560+60*i,-15);put(g('block-%d'%i),t+.14,-8,rate=.75)
put(g('soil_dump-1'),at(11,'now')-.05,-11,ln=.8,fo=.3)
for i in range(4):pop(at(11,'now')+.35+i*.22,300-30*i,-17)
for t in U[:2]:key(t+.04,-8);key(t+.34,-9)
key(U[2]+.04,-6);put(g('snap-0'),U[2]+.08,-7,rate=1.4);put(g('tap-0'),U[2]+.75,-15,rate=1.8)
put(g('paper-0'),at(13,'foundation')-.1,-11,ln=.9,fo=.3);put(g('soil_dump-2'),at(13,'page')+.75,-12,ln=.8,fo=.3);put(g('quake-0'),at(13,'far'),-15,ln=1.4,fi=.2,fo=.5)
put(g('birds-1'),L[14][0],-24,ln=L[15][0]-L[14][0],fi=.05,fo=.05);put(g('shovel_dig-1'),at(14,'pushes')-.02,-11,rate=1.3,ln=.4,fo=.2);put(g('thud-0'),at(14,"elephant's")-.22,-2,rate=.45);put(g('quake-1'),at(14,"elephant's")-.22,-10,ln=.8,fo=.5)
put(g('concrete_splat-1'),at(15,'wide')-.05,-10,rate=.7);put(g('block-2'),at(15,'wide')+.2,-9,rate=.6)
t=L[16][0]-.1;d=2*np.pi/7.4
i=0
while t<at(16,'block')+.1:
  put(g('block-%d'%(i%5)),t+d*.6,-9);put(g('trowel_tap-0'),t+d*.85,-20,ln=.2,fo=.1);t+=d;i+=1
a,b=at(16,'block')-.1,L[17][0]+.05
for i,t in enumerate(np.arange(a,b,.075)):put(g('block-%d'%(i%5)),t,-15,rate=1.1+.35*(t-a)/(b-a),ln=.12,fo=.06)
put(g('tile-0'),L[17][0]+.28,-9);put(g('applause-0'),L[17][0]+.2,-19,ln=2.4,fi=.2,fo=.9)
put(g('paper-0'),at(18,'opens')-.3,-10,ln=.7,fo=.3);put(g('paper-0'),at(18,'one')-.7,-17,rate=1.2,ln=.4,fo=.2);put(g('clocktick-0'),at(18,'floor')+.35,-20,ln=.15)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (at(1,'build')-.1,at(2,'skips')+.1,L[3][0]-.1,N9-.2,L[4][0],at(4,'every')-.3,at(4,'finds')-.3,at(5,'concrete')-.1,PP+.2,L[6][0]+.1,L[7][0]+.1,at(7,'straightens'),L[8][0],L[9][0],at(10,'heavier')-.3,at(11,'another')-.3,at(11,'now')-.1,L[12][0]-.35,at(13,'page')+.7,L[14][0],L[15][0]-.1,L[16][0]-.15,at(16,'block'),L[17][1]-.2,L[18][0]):wh(t)
wh(at(18,'floor')+.2,.75,-13)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.85*((tm>DR-.35)&(tm<L[9][0]))-.55*((tm>RN-.2)&(tm<L[11][0]))-1.0*((tm>U[2]+.1)&(tm<L[13][0]))-1.0*(tm>at(18,'plans')+.35);mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music stops where the house falls, where UNDO breaks and before the last words
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.40;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
