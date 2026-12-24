# The sound of the film of the horse instead of a mower: python3 scripts/shorts/horse-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/horse/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[14][1]+.75;N=int(DUR*SR)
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
E=lambda n:L[n][0]
def gal(t,ln,db=-12,ss=0,rate=1):put(g('shorts/gallop'),t,db,rate=rate,ln=ln,ss=ss,fi=.08,fo=.15)
def goat(t,db=-11,rate=1):put(g('shorts/goat'),t,db,rate=rate,fi=.01,fo=.1)
def chew(a,b,db=-17,per=.34):   # grass torn and ground by the teeth: short soft crunches, two and two
  q=np.random.RandomState(5);t=a;i=0
  while t<b:
    n=int((.13 if i%3 else .2)*SR);x=q.randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/2300))/1.0)**2);x=np.fft.irfft(X,n)*np.hanning(n)*(.55+.45*np.sign(np.sin(np.arange(n)/SR*2*np.pi*38)));put(x,t,db+q.uniform(-4,0));t+=per*q.uniform(.85,1.15);i+=1
def hoof(t,db=-13,rate=.8,k=0):put(g('thud-0'),t,db,rate=rate,ln=.16,fo=.1)
def splat(t,db=-13,r=1):put(g('concrete_splat-%d'%(int(t*10)%2)),t,db,rate=r,ln=.45,fo=.2)
by=at(1,'buy')-.1
put(g('birds-0'),0,-27,ln=4,fi=.1,fo=.5);put(g('grinder-0'),0,-19,rate=.35,ln=by,fi=.02,fo=.08)
for i in range(3):put(g('turf-%d'%i),.05+.8*i,-20)
def bub(t,f=420,db=-12):   # the cloud of a thought swells: a soft rising tone
  n=int(.16*SR);u=np.arange(n)/SR;put(np.sin(2*np.pi*(f*u+f*2.4*u*u))*np.hanning(n),t,db)
for i in range(3):bub(-.02+.08*i+.02,380+90*i,-20)
bub(.24,300,-13)
put(g('cash-0'),by+.05,-14)
for i in range(6):hoof(by+.08+.30*i,-17,.75);put(g('turf-%d'%(i%3)),by+.08+.30*i,-24)
chew(at(1,'and'),E(2)-.1,-16)
for i in range(6):hoof(at(1,'and')+.1+.62*i,-22,.7)
put(g('crickets-0'),E(2)-.1,-19,ln=at(2,'and')-E(2),fi=.05,fo=.1);chew(E(2),at(2,'and')-.1,-12)
chew(at(2,'and'),at(2,'down')-.15,-14,.13);chew(at(2,'down'),at(2,'dirt')+.0,-10,.3);put(g('turf-1'),at(2,'dirt')+.05,-10)
u=at(3,'one')
put(g('wind-0'),E(3)-.1,-20,ln=E(4)-E(3),fi=.3,fo=.2);put(g('thud-0'),at(3,'two')+.1,-10,rate=.7);put(g('chisel-0'),at(3,'two')+.1,-20)
put(g('truck-0'),E(4)-.1,-19,ln=at(4,'truckload')-E(4)-.1,fi=.05,fo=.3);put(g('backup-0'),E(4),-25,ln=max(.5,at(4,'truckload')-E(4)-.3),fo=.05)
for i in range(8):put(g('thud-0'),at(4,'truckload')+.085*i+.50,-15,rate=1.1+.05*(i%3),ln=.3,fo=.2);put(g('fabric-1'),at(4,'truckload')-.12+.085*i,-22,rate=1.6,ln=.4,fo=.2)
chew(at(4,'hay')+.3,E(5)-.1,-15)
chew(E(5),at(5,'rains')-.3,-13)
for i in range(5):put(g('turf-%d'%i),E(5)+.35+.55*i,-20)
rn=at(5,'rains')-.2
put(g('rain-0'),rn,-15,ln=E(6)-rn,fi=.05,fo=.15);put(g('thunder-0'),rn+.05,-9,ln=2.2,fo=1)
for i in range(4):splat(at(5,'thousand')-.1+.36*i,-15,1.1)
for i in range(7):
  t=at(5,'stomps')+.27*i
  if t<E(6)-.2:splat(t,-9,.8+.08*(i%3));hoof(t,-10,.7)
a0,b0,c0,t0,d0=E(6)-.1,at(6,'rolls')-.1,at(6,'packs')-.1,at(6,'on')-.12,at(6,'and')-.1
for i in range(5):
  t=a0+.05+.385*i
  if t<b0-.2:put(g('shovel_dig-%d'%i),t,-11,ln=.4,fo=.1);splat(t+.26,-19,1.3)
put(g('fabric-1'),b0,-12,rate=.8,ln=c0-b0,fi=.1,fo=.2)
put(g('gravel_pour-0'),c0,-10,ln=t0-c0,fi=.05,fo=.2)
for i in range(6):
  t=t0+.03+.345*i
  if t<d0-.05:put(g('compactor-0'),t+.26,-30,ln=.05);put(g('thud-0'),t+.27,-9,rate=1.05,ln=.25,fo=.15);put(g('gravel_dig-%d'%(i%6)),t+.27,-20,ln=.2,fo=.1)
for i,o in enumerate((0,.18,.34,.48,.62,.76,.95)):put(g('plank-%d'%(i%3)),d0+.05+o+.24,-10);put(g('hammer_nail-%d'%(i%8)),d0+.05+o+.32,-14)
for i in range(4):put(g('footstep-%d'%i),at(6,'little')+.28*i,-15,rate=.8,ln=.2,fo=.1)
put(g('rain-0'),E(7)-.1,-17,ln=E(8)-E(7),fi=.05,fo=.15);put(g('water_pour-0'),E(7)+.05,-15,ln=at(7,'and')-E(7)-.1,fi=.2,fo=.3)
for i in range(4):put(g('footstep-%d'%(i%5)),E(8)+.42*i,-19,rate=.8,ln=.2,fo=.1)
put(g('wind-0'),E(8)-.1,-24,ln=at(8,'so')-E(8),fi=.1,fo=.2)
def bite(t,db=-9):put(g('wood_crack-%d'%(int(t*7)%3)),t,db,rate=1.5,ln=.35,fo=.15);put(g('snap-0'),t+.05,db-6,rate=1.2,ln=.15,fo=.08)
bo=at(8,'bored')+.15
for i in range(5):bite(bo+i*(E(9)-.1-bo-.15)/5-.03,-9)
chew(bo+.2,E(9)+2.0,-20,.3)
for i in range(5):bite(E(9)+i*.36-.03,-11)
goat(at(9,'friend')-.25,-13)
for i in range(6):put(g('footstep-%d'%(i%5)),at(9,'so')+.24*i,-19,rate=1.5,ln=.14,fo=.07)
goat(at(9,'goat')+.35,-12,1.06)
put(g('wire-0'),at(9,'net')-.1,-17,ln=.4,fo=.2);put(g('fabric-1'),at(9,'hangs'),-17,ln=.9,fo=.3);chew(at(9,'net')+.6,E(11)-.15,-13)
chew(E(11),at(11,'hay')-.15,-15,.25);goat(at(11,'hay')-.05,-11,.95)
for t in (at(11,'hops')-.98,at(11,'hops')-.38,at(11,'hops')):put(g('thud-0'),t,-13,rate=1.4,ln=.2,fo=.1);put(g('fabric-1'),t,-20,rate=2,ln=.2,fo=.1)
put(g('turf-2'),at(11,'hops')+.88,-9);hoof(at(11,'hops')+.88,-10,1.1)
q=np.random.RandomState(6)
for i in range(9):put(g('snap-0'),at(11,'eats')-.2+.21*i,-17-q.uniform(0,4),rate=2+q.uniform(-.3,.3),ln=.08,fo=.04)
goat(at(11,'roses')+.35,-15,1.1)
for i in range(3):hoof(E(12)-.05+.3*i,-15,.8)
put(g('creak-0'),at(12,'leans')+.1,-15,ln=.7,fo=.3);chew(at(12,'and',1),E(13)-.1,-10,.3)
put(g('applause-0'),E(13)+.05,-18,ln=1.8,fi=.05,fo=.8)
put(g('grinder-0'),at(13,'and'),-32,rate=.35,ln=at(13,'because')-at(13,'and')-.2,fi=.2,fo=.4);put(g('wind-0'),at(13,'because'),-18,ln=E(14)-at(13,'because'),fi=.2,fo=.2)
put(g('birds-0'),E(14)-.1,-22,ln=DUR-E(14)+.1,fi=.1,fo=.1);chew(E(14)-.1,DUR,-12);goat(at(14,'mad')+.35,-17,.95)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (by-.3,at(1,'and')-.3,E(2)-.3,at(2,'and')-.3,E(3)-.2,E(4)-.3,E(5)-.3,at(5,'rains')-.4,at(5,'stomps')-.3,E(6)-.3,at(6,'rolls')-.3,at(6,'packs')-.3,at(6,'and')-.3,E(7)-.3,E(8)-.3,E(9)-.3,at(9,'so')-.3,E(10)-.3,E(11)-.3,at(11,'so')-.3,at(11,'and')-.3,E(12)-.3,E(13)-.3,at(13,'and')-.3,E(14)-.3):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.6*((tm>at(5,'rains')-.2)&(tm<E(6)-.1))-.7*((tm>at(13,'because')-.1)&(tm<E(14)));mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music steps back for the rain and for the pause before the last joke
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
