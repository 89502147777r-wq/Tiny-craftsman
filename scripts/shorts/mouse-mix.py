# The sound of the mouse film: python3 scripts/shorts/mouse-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/mouse/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[11][1]+.45;N=int(DUR*SR)
def at(n,w):
  import re
  for a in W:
    if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z']","",a[2].lower())==w:return a[0]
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
T=dict(gnaw=at(2,'mouse'),cat=L[3][0],second=at(3,'second'),alive=at(3,'alive'),slots=at(4,'slots'),rain=at(6,'rains')-.35,brick=at(6,'brick'),those=at(6,'those'),open=at(8,'open'),mesh=at(8,'push'),mice=at(8,'mice'),con=L[10][0],bad=L[11][0]);print(T)
g=rd
put(g('foam-0'),0,-13,ln=L[1][1]-.9,fo=.4);put(g('birds-0'),0,-27,ln=T['rain']+.4,fo=1,fi=.3);put(g('birds-1'),L[9][0]+.3,-25,ln=DUR-L[9][0]-.3,fi=.8,fo=.2)
put(g('crickets-0'),L[1][1]-.25,-18,ln=1.5,fi=.2,fo=.7)
r=np.random.RandomState(3)
for t in np.arange(T['gnaw'],L[2][1]-.35,.085):put(g('wood_crack-%d'%r.randint(3)),t,-17-5*r.rand(),rate=2.2+r.rand(),ln=.06,fo=.04)
m=g('shorts/mouse');put(m,L[2][1]-.3,-10,rate=1.25);put(g('shorts/kitten'),T['cat']+.75,-11)
put(m,T['second']+.5,-9,rate=1.4);put(g('thud-0'),T['alive']+.02,-13)
for i in range(9):put(g('tap-0'),T['alive']+.1+i*.09,-23,rate=1.8,ln=.05)
put(g('fabric-0'),T['alive']-.05,-14)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (L[2][1]-.15,L[4][0]+.05,L[5][0]-.2,T['brick']-.45,L[8][0]-.05,L[10][0]-.25,L[11][0]-.05):wh(t)
for i in range(6):put(g('plaster-0') if i%2 else g('concrete_splat-0'),T['slots']-1.35+i*.27,-15,rate=1.5,ln=.22,fo=.12)
put(g('thunder-0'),T['rain']-.05,-9,ln=3.2,fo=1.8);put(g('rain-0'),T['rain'],-15,ln=L[9][0]+.7-T['rain'],fi=.8,fo=1.0)
for i in range(14):put(g('drip-%d'%(i%2)),T['brick']+1+i*.3,-17,rate=.9+.4*r.rand())
put(g('creak-0'),L[7][0]+.5,-15,ln=1.5,fo=.5)
put(g('snap-0'),T['open']+.12,-8);put(g('water_pour-0'),T['open']+.35,-13,ln=L[9][0]+.4-T['open']-.35,fi=.15,fo=.9)
put(g('metal_hit-0'),T['mesh']+.4,-15,rate=1.5,ln=.35,fo=.25)
put(m,T['mice']+.35,-9,rate=1.3);put(g('tap-0'),T['mice']+.35,-14);put(g('tap-0'),T['mice']+.72,-15)
put(m,T['bad']+.35,-13,rate=1.5);put(m,T['bad']+1.45,-14,rate=1.15);put(g('shorts/meow'),L[11][1]-.12,-13,ln=.56,fo=.1)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,3)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;mu*=1-.8*((tm>T['rain']-.05)&(tm<T['open']))*np.clip((tm-T['rain'])/.4,0,1)
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.55+.45*duck)
k=.40;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
