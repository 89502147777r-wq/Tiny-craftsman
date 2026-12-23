# The sound of the mouse film: python3 scripts/shorts/mouse-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/mouse/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[12][1]+.45;N=int(DUR*SR)
def at(n,w):
  import re
  for a in W:
    if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w:return a[0]
  return L[n][0]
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
T=dict(gnaw=at(2,'mouse'),wool=at(3,'steel'),she=at(3,'she'),pencil=at(4,'pencil'),twice=at(4,'twice'),screw=at(5,'screw'),noth=at(5,'nothing'),climb=at(6,'climb'),slips=at(6,'slips'),attic=at(6,'attic'),chews=at(6,'chews'),out=at(6,'lights'),cat=L[7][0],sees=at(7,'sees'),sniffs=at(7,'sniffs'),sleep=at(7,'sleep'),feed=at(7,'feeding'),enough=L[8][0],crack=at(8,'crack'),pipe=at(8,'pipe'),vent=at(8,'vent'),roof=at(8,'roof'),locked=at(9,'locked'),babies=at(9,'babies'),six=at(9,'six'),oneway=at(10,'one-way'),family=at(10,'family'),wont=at(10,"won't"),con=L[11][0],nb=L[12][0]);print(T)
g=rd;r=np.random.RandomState(3)
put(g('foam-0'),0,-13,ln=L[1][1]-.9,fo=.4)
put(g('birds-0'),0,-27,ln=L[1][1]-.3,fo=.6,fi=.3);put(g('birds-1'),L[2][1],-26,ln=T['climb']-L[2][1],fi=.8,fo=.8);put(g('birds-0'),T['cat']+.2,-27,ln=DUR-T['cat']-.2,fi=.6,fo=.2)
put(g('crickets-0'),L[1][1]-.25,-18,ln=1.6,fi=.2,fo=.7);put(g('crickets-0'),T['climb']+.3,-21,ln=T['cat']-T['climb']-.3,fi=.8,fo=.3)
def gnaw(a,b,db=-17):
  for t in np.arange(a,b,.085):put(g('wood_crack-%d'%r.randint(3)),t,db-5*r.rand(),rate=2.2+r.rand(),ln=.06,fo=.04)
def run(a,b,db=-21,step=.075):   # small claws
  for t in np.arange(a,b,step):put(g('tap-0'),t,db-4*r.rand(),rate=1.7+.5*r.rand(),ln=.045)
gnaw(T['gnaw'],L[2][1]-.35);m=g('shorts/mouse')
for i in range(4):put(g('fabric-0'),T['wool']-.1+i*.2,-15,rate=1.7,ln=.18)
for i in range(3):put(g('metal_hit-1'),T['she']+.1+i*.22,-24,rate=2.2,ln=.12,fo=.09)
put(m,L[4][0]-.35,-11,rate=1.3)
for i in range(16):put(g('gravel_dig-%d'%(i%6)),L[4][0]+.95+i*(T['pencil']-1.3-L[4][0])/16,-25,rate=1.8,ln=.08,fo=.05)
put(m,T['twice']+.05,-14,rate=1.5)
a=T['screw']+.1;n=5;d=(T['noth']-.15-a)/n
put(g('metal_hit-0'),T['screw']-.02,-14,rate=1.3,ln=.4,fo=.3)
for i in range(n):put(g('screwdriver-%d'%(i%2)),a+i*d,-15,rate=1.15,ln=.6*d,fo=.08)
for t in (T['noth']+.05,T['noth']+.45):put(g('metal_hit-1'),t,-20,rate=1.9,ln=.15,fo=.1)
run(T['climb']+.15,T['slips']+.35,-19);run(T['slips']+.5,T['attic']+.7,-24)
gnaw(T['chews']-.05,T['out']-.05,-16)
for t in (T['chews']+.35,T['out']-.12):put(g('welding-0'),t,-15,rate=1.3,ln=.14,fo=.08)
put(g('welding-1'),T['out']+.02,-9,ln=.22,fo=.15);put(g('snap-0'),T['out']+.0,-9);put(g('thud-0'),T['out']+.06,-12,rate=.7)
put(g('shorts/kitten'),T['cat']+.6,-11)
for i in range(5):put(g('shorts/mouse'),T['sniffs']+.05+i*.16,-25,rate=.6,ln=.07)
put(g('fabric-1'),T['sleep']+.05,-15);put(g('thud-0'),T['sleep']+.25,-17,rate=1.3)
put(g('pot-0'),T['feed']-.02,-15,rate=1.5,ln=.3,fo=.2);put(g('gravel_pour-0'),T['feed']+.05,-24,rate=1.7,ln=.4,fo=.2)
for i in range(3):put(g('plaster-0') if i%2 else g('concrete_splat-0'),T['enough']+.15+i*.28,-16,rate=1.5,ln=.22,fo=.12)
for i in range(5):put(g('metal_hit-%d'%(i%2)),T['crack']+.05+i*.12,-21,rate=1.8,ln=.14,fo=.1)
for t in (T['pipe'],T['vent'],T['roof']-.2,T['roof']+.15):put(g('metal_hit-0'),t+.15,-15,rate=1.3,ln=.32,fo=.25)
put(g('gate_latch-0'),T['locked']+.05,-10);put(m,T['locked']+.3,-11,rate=1.2)
for i in range(6):put(m,T['babies']+.2+i*.19,-15,rate=1.9+.12*(i%3),ln=.3)
for t in (L[9][1]+.75,T['oneway']-.75):put(g('screwdriver-0'),t,-15,rate=1.15,ln=.4,fo=.1)
put(g('gate_latch-1'),T['oneway']+.1,-13,rate=1.3)
put(m,T['family']+.05,-12,rate=1.25)
for i in range(7):put(g('lid-0'),T['family']+.1+(i*.17+.07 if i else 0),-20,rate=1.9,ln=.12,fo=.08)
run(T['family']+.3,T['family']+2,-24);put(g('tap-0'),T['wont']+.08,-11,rate=1.2);put(m,T['wont']+.3,-13,rate=1.9)
put(g('applause-0'),T['con']+.15,-23,ln=1.9,fi=.2,fo=.9)
put(g('foam-0'),T['nb']+1.5,-14,ln=DUR-T['nb']-1.5,fi=.15,fo=.02);put(m,DUR-.75,-11,rate=1.25);put(m,DUR-.45,-14,rate=1.8)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (L[2][1]-.15,L[4][0]+.2,L[4][0]+1.0,T['screw']-.1,L[6][0]-.1,T['slips']+.3,T['attic']-.1,T['out']+.1,T['enough']-.1,T['pipe']-.35,T['roof']-.35,L[9][0]-.05,L[10][0]-.1,T['con']-.15,T['nb']-.05,T['nb']+.9):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;mu*=1-.9*((tm>T['out'])&(tm<T['cat']))-.6*((tm>L[9][0]-.4)&(tm<T['six']))   # the music stops with the light and drops for the bad news
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.55+.45*duck)
k=.40;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
