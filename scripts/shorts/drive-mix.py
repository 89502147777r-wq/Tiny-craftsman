# The sound of the driveway film: python3 scripts/shorts/drive-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/drive/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[14][1]+.5;N=int(DUR*SR)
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
E9=at(9,'every');CR=at(11,'crumbles')
for a,b,k in ((0,at(2,'today'),0),(L[5][0],at(5,'midnight')-.3,1),(L[8][0],L[10][0],0),(L[10][0],L[11][0],1),(L[13][0],DUR,0)):put(g('birds-%d'%k),a,-26,ln=b-a,fi=.1 if a==0 else .5,fo=.5)
# the hose: a shower on hard concrete, a stream into the soft one
for a,b,d in ((0,L[2][0]-.15,-12),(at(5,'waters')-.15,at(5,'one')-.05,-13),(at(5,'waters',1)-.1,L[6][0]-.15,-14)):put(g('watering-0'),a,d,ln=b-a,fi=.02 if a==0 else .1,fo=.15);put(g('sprinkler-0'),a,d-7,ln=b-a,fi=.05,fo=.15)
put(g('water_pour-0'),at(3,'early')-.1,-9,ln=L[4][0]-.25-at(3,'early'),fi=.05,fo=.2);put(g('concrete_splat-0'),at(3,'early')+.15,-10);put(g('concrete_splat-1'),at(3,'soft'),-11,rate=.8);put(g('concrete_splat-1'),at(3,'soup')-.05,-9,rate=.7)
put(g('shorts/laugh'),at(1,'laughing')-1.4,5,ln=1.95,fo=.2)   # the neighbour (the owner, 2026-12-25: he laughed without a sound)
put(g('rewind-0'),L[2][0]-.24,-16,ln=.45,fo=.2)
put(g('concrete-0'),at(2,'poured')-.35,-7,ln=at(2,'today')-at(2,'poured')+.6,fi=.05,fo=.3)
for i in range(3):put(g('rake-%d'%i),at(2,'poured')-.2+.42*i,-13)
put(g('creak-0'),at(3,'grabs')+.05,-18,rate=1.5,ln=.4,fo=.2)
t=L[4][0];i=0
while t<at(4,'sifts')-.15:put(g('rake-%d'%(i%6)),t,-8,rate=.8);t+=.34;i+=1
put(g('concrete_splat-0'),at(4,'soup')-.02,-6,rate=.75)
t=at(4,'sifts');i=0
while t<at(4,'cake')+.1:put(g('sand_pour-%d'%(i%3)),t,-13-(i%2),rate=1.35,ln=.3,fi=.03,fo=.12);t+=.26;i+=1
t=at(4,'rubs')-.05;i=0
while t<L[4][1]+.1:put(g('trowel-0'),t,-10-(i%2)*2,ln=.42,ss=.1+.12*(i%3),fi=.05,fo=.15,rate=1.05-.1*(i%2));t+=.42;i+=1
put(g('trowel_tap-0'),L[5][0],-13,ln=.3,fo=.1);put(g('trowel_tap-0'),at(5,'hard'),-10,ln=.3,fo=.1,rate=.8)
put(g('crickets-0'),at(5,'midnight')-.3,-14,ln=L[6][0]-at(5,'midnight')+.2,fi=.25,fo=.25)
for k in range(3):put(g('fabric-%d'%(k%2)),at(6,'covers')-.25+.3*k,-7,ln=.6,fo=.25)
put(g('fabric-0'),at(6,'blankets')+.2,-10,ln=.6,fo=.3)
put(g('wind-0'),L[7][0]-.1,-7,ln=L[8][0]-L[7][0]+.1,fi=.3,fo=.5);put(g('fabric-1'),at(7,'takes')-.1,-4,ln=.8,rate=.8,fo=.3);put(g('fabric-0'),at(7,'takes')+.45,-7,ln=.9,rate=.7,fo=.4);put(g('fabric-1'),at(7,'drops')-.1,-5,rate=.7,ln=.9,fo=.4);put(g('thud-0'),at(7,'drops')+.15,-10,rate=.8)
put(g('sheet-0'),L[8][0]-.05,-9,ln=1.2,fi=.05,fo=.3);put(g('sheet-1'),at(8,'sheet')-.1,-10,ln=.8,fo=.3)
for i in range(8):put(g('plank-%d'%(i%3)),at(8,'heavy')+.12+i*(at(8,'edges')+.1-at(8,'heavy')-.12)/7,-7-(i%3))
put(g('wind-0'),at(8,'wind')-.15,-17,ln=1.0,fi=.2,fo=.4);put(g('drip-0'),at(8,'water')+.1,-15,ln=1.1,fo=.4)
for i in range(-9,9):   # the ball
  a=E9+.02+.62*i
  if L[8][1]+.7<a<L[10][0]-.1:put(g('thud-0'),a,-8,rate=1.7,ln=.22,fo=.1)
for k in range(2):put(g('sand_pour-%d'%k),at(9,'dust')-.05+.3*k,-18,ln=.4,fi=.05,fo=.2)
# the truck
A0=L[11][0]-.3;put(g('truck-0'),A0,-9,ln=CR+1.3-A0,fi=.3,fo=.4);put(g('truck-1'),at(11,'his')-.3,-11,ln=L[12][0]-at(11,'his')+.2,fi=.15,fo=.5)
put(g('collapse-0'),CR-.35,-4,ln=1.6,fo=.6);put(g('collapse-1'),CR+.45,-7,ln=1.2,fo=.5);put(g('thud-0'),CR-.3,-4,rate=.6)
for i in range(8):put(g('debris-%d'%(i%4)),CR-.4+.2*i,-6-4*r.rand(),rate=.85+.4*r.rand())
put(g('thud-0'),at(11,'scratch')+.15,-15,rate=1.3)
put(g('water-0'),at(12,'water')-.2,-15,ln=1.1,fi=.2,fo=.3);put(g('drip-1'),at(12,'sun'),-20,ln=1.2,fo=.4)
for k in range(3):put(g('debris-%d'%k),at(12,'lose')+.35*k,-12,rate=1.3,ln=.7,fo=.3)
put(g('sand_pour-2'),at(12,'lose'),-14,ln=1.1,fo=.4)
put(g('applause-0'),L[13][0]+.1,-19,ln=2.4,fi=.2,fo=.8)
put(g('watering-0'),L[14][0]-.25,-11,ln=DUR-L[14][0]+.25,fi=.15,fo=.12)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (at(1,'neighbor')-.3,L[2][0]-.3,at(2,'sun')-.4,L[3][0]-.2,at(3,'soft')-.3,L[4][0]-.1,at(4,'sifts')-.4,at(4,'rubs')-.4,L[5][0]-.1,at(5,'noon')-.4,at(5,'midnight')-.4,L[6][0]-.3,L[7][0],L[8][0]-.3,at(8,'water')-.4,L[9][0]-.3,L[10][0]-.2,L[11][0]-.2,at(11,'his')-.3,L[12][0]-.3,at(12,'dry')-.4,at(12,'half')+.2,L[13][0]-.3,L[14][0]-.3):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.85*((tm>at(5,'midnight')-.2)&(tm<L[6][0]))-.7*((tm>at(7,'wind')-.1)&(tm<L[8][0]))-.95*((tm>at(11,'crumbles')-.35)&(tm<at(11,'his')))-1.0*(tm>at(14,'really')-.05);mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music stops at night, in the wind, where the slab breaks and before the last word
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
