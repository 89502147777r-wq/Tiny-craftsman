# The sound of the film of the woodpecker: python3 scripts/shorts/wood-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/wood/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[13][1]+.75;N=int(DUR*SR)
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
  a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=max(0,int(t*SR));x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
g=rd;r=np.random.RandomState(3)
# the drumming, our own synthesis: a short click and the ring of what is hit; the strikes are those of film.js (7.5 a second)
def ring(F,T,click,ln):
  n=int(ln*SR);tt=np.arange(n)/SR;q=np.random.RandomState(7);o=sum(a*np.sin(2*np.pi*f*tt+q.rand()*6)*np.exp(-tt/d) for f,a,d in zip(F,(1,.7,.5,.35,.2),T));return o/np.abs(o).max()+click*q.randn(n)*np.exp(-tt/.0025)
PIPE=ring((620,1010,1730,2890,4300),(.09,.07,.05,.035,.02),.5,.4);WOOD=ring((340,560,890,1500,2300),(.030,.022,.014,.008,.005),.6,.16);BOARD=ring((190,410,760,1300,2100),(.045,.03,.018,.01,.006),.4,.22);DRUM=ring((92,168,295,640,1180),(.22,.18,.13,.10,.07),.35,.7)
def tap(x,a,b,db,per=1/7.5):
  k=0
  while a+k*per<b-.02:put(x,a+k*per,db+r.uniform(-1.2,1.2),fi=.0005,fo=.02,rate=r.uniform(.985,1.015));k+=1
M1=at(1,"man's");tap(PIPE,-.0,M1+.35,-7);tap(PIPE,at(2,'pipe')-.25,L[3][0]-.1,-7)
for a,b,c in ((at(4,'wall')+.05,at(4,'right')-.1,WOOD),(at(4,'right')-.1,at(4,'that')-.1,BOARD),(at(4,'hollow')-.2,at(4,'and')-.22,BOARD),(at(4,'and')-.1,at(4,'hole')+.12,WOOD),(L[8][0]-.1,at(8,'ad')+.72,BOARD)):tap(c,a,b,-8)
tap(PIPE,L[6][0]-.02,L[6][0]+.22,-14);tap(DRUM,at(6,'but')-.05,L[7][0]-.2,-3);tap(PIPE,at(13,'land')+.35,DUR,-7);tap(PIPE,at(13,'land')+.41,DUR,-11,1/7.1)
for i in range(3):put(g('thud-0'),at(3,'quiet')+.05+.27*i,-13,rate=1.8,ln=.12,fo=.06)   # the beak in the foam
put(g('creak-0'),M1+.1,-15,ln=.5,fo=.2);put(g('fabric-1'),M1+.12,-14,rate=.9)
def call(t,f=2600,n=5,db=-20,d=.055,gap=.075):
  for i in range(n):
    m=int(d*SR);tt=np.arange(m)/SR;put(np.sin(2*np.pi*np.cumsum(f*(1.15-.5*tt/d))/SR)*np.hanning(m)+.25*np.sin(4*np.pi*np.cumsum(f*(1.15-.5*tt/d))/SR)*np.hanning(m),t+i*gap,db)
call(at(2,'ad')+.1,2500,4);call(at(2,'wife'),2700,7,-19);call(at(8,'stops')+.35,2600,3,-20);call(at(8,'stops')+.65,3100,3,-20);call(at(11,'looking'),3000,5,-21);call(at(11,'you',1),2600,4,-21)
def chicks(a,b,db):
  q=np.random.RandomState(9)
  for i in range(4):
    t=a+q.rand()*.2
    while t<b:call(t,3900+350*i,1,db+q.uniform(-3,1),.07);t+=q.uniform(.10,.17)
chicks(at(8,'later')-.05,at(8,'behind'),-17);chicks(at(8,'behind'),at(8,'screaming'),-19);chicks(at(8,'screaming')-.3,L[9][0]-.1,-14);chicks(L[9][0]-.1,at(9,'with')-.1,-20);chicks(L[10][0],at(10,'fly')+.1,-20)
put(g('fabric-1'),at(3,'wraps')+.1,-13,rate=.8,ln=.6,fo=.2);put(g('fabric-1'),at(3,'foam')-.05,-12,rate=.6,ln=.5,fo=.2)
c0,n5=at(5,'covers'),at(5,'no');put(g('sheet-0'),c0+.12,-10,ln=.5,fo=.25)
for i in range(4):put(g('drill-0'),c0+.30+(n5-.54-c0)/4*(i+.7),-13,rate=1.25,ln=.2,fi=.01,fo=.05)
bg=at(6,'biggest');put(g('metal_hit-0'),bg-.02,-10,rate=.8);put(g('thud-0'),bg+.42,-9);put(g('glass-1'),bg+.45,-15);put(g('wood_crack-0'),bg+.5,-16)
put(g('drill-0'),L[7][0]-.05,-16,rate=1.25,ln=.22,fi=.01,fo=.05);put(g('sheet-0'),at(7,'takes'),-10,ln=.6,fo=.3)
for i in range(2):put(g('snap-0'),at(7,'earplugs')+.16+.05*i,-14,rate=1.5,ln=.1,fo=.05)
def snore(t,db=-15):
  n=int(.75*SR);tt=np.arange(n)/SR;x=np.random.RandomState(4).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((f-260)/170)**2)+.4*np.exp(-((f-900)/250)**2);put(np.fft.irfft(X,n)*(.35+.65*np.maximum(0,np.sin(2*np.pi*27*tt)))*np.hanning(n),t,db)
snore(at(7,'he',1));snore(at(7,'baby')+.02);snore(at(9,'sleeps')+.1,-18);snore(L[12][1]-3.0 if 0 else at(12,'he'),-15);snore(at(12,'until')+.2,-16)
for i in range(30):put(g('fabric-1'),at(9,'with')+(at(9,'month')+.1-at(9,'with'))/30*i,-21,rate=2.2,ln=.07,fo=.04)
put(g('wood_crack-0'),at(9,"it's")-.12,-16,rate=1.6,ln=.15,fo=.08)
for i in range(4):put(g('fabric-1'),at(10,'fly')-.2+.27*i,-15,rate=1.8,ln=.25,fo=.15)
for i in range(4):put(g('rake-%d'%(i%3)),at(10,'cleans')+.02+.2*i,-15,rate=1.4,ln=.18,fo=.08)
put(g('thud-0'),at(10,'closes')+.0,-13,rate=1.4);put(g('fabric-1'),at(10,'hangs')+.05,-13,rate=.6,ln=.9,fo=.3);put(g('creak-1'),at(10,'puts')-.6,-16,rate=.7,ln=1.0,fo=.4);put(g('thud-0'),at(10,'tree')+.05,-8,rate=.8)
put(g('applause-0'),L[12][0]+.05,-20,ln=1.2,fi=.1,fo=.5);put(g('birds-0'),L[11][0],-23,ln=L[12][0]-L[11][0]+1.8,fi=.2,fo=.4)
def buzz(t,ln,db):
  n=int(ln*SR);tt=np.arange(n)/SR;put(np.sign(np.sin(2*np.pi*165*tt))*.5+np.sin(2*np.pi*330*tt),t,db,fi=.01,fo=.03)
for i in range(4):buzz(at(12,'noon')-.05+i*.42,.28,-17)
put(g('fabric-1'),at(13,'takes'),-12,rate=.7,ln=.6,fo=.2);put(g('thud-0'),at(13,'six')+.28,-17,rate=1.6)
for i in range(6):put(g('fabric-1'),at(13,'six')+[.30,.62,.86,1.10,1.32,1.56][i]-.25,-15,rate=1.9,ln=.25,fo=.15)
put(g('birds-1'),0,-25,ln=M1,fi=.05,fo=.2)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (at(1,'drumming')+.2,L[2][0]-.3,at(2,'loudest')-.4,L[3][0]-.3,L[4][0]-.3,at(4,'right')-.3,at(4,'and')-.3,L[5][0]-.3,at(6,'built')-.3,L[7][0]-.3,at(7,'buys')-.3,L[8][0]-.3,at(8,'three')-.3,L[9][0]-.3,at(9,'with')-.3,L[10][0]-.3,at(10,'and',1)-.3,L[12][0]-.3,at(12,'so')-.3,L[13][0]-.3):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.8*((tm>at(6,'but')-.05)&(tm<L[7][0]-.1))-.85*((tm>at(12,'misses')+.4)&(tm<L[13][0]))-1.0*(tm>at(13,'land')+.2);mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music steps back for the big drum, before the last line and for the last drumming
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
