# The sound of the film of the flooded basement: python3 scripts/shorts/flood-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/flood/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[16][1]+.8;N=int(DUR*SR)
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
def pumps(a,b,db=-19,rate=1.5):put(g('pump-0'),a,db,rate=rate,ln=b-a,fi=.12,fo=.2)
def river(a,b,db=-20):put(g('flood-0'),a,db,ln=b-a,fi=.15,fo=.25)
def splash(t,db=-14,rate=1):put(g('water_pour-0'),t,db,rate=rate,ln=.6,fi=.02,fo=.4)
def crack(t,db=-10,rate=.8):put(g('stone-%d'%(int(t*10)%4)),t,db,rate=rate,ln=.35,fo=.2);put(g('snap-%d'%(int(t*7)%2)),t,db-5,rate=.7,ln=.25,fo=.15)
so,own=at(1,'so'),at(1,'own')
# the hose from the very first frame, the river, the hose again
put(g('watering-0'),0,-11,ln=at(1,'river')+.4,fi=.005,fo=.2);river(at(1,'river')+.1,so,-11)
put(g('watering-0'),so-.1,-13,ln=E(2)-so,fi=.1,fo=.2);splash(own,-16);put(g('birds-0'),E(2)-.2,-26,ln=E(4)-E(2),fi=.3,fo=.4)
ad=at(2,'and')
for i in range(3):put(g('fabric-%d'%(i%2)),E(2)+.05+.62*i,-19,ln=.4,fo=.2);put(g('sand_pour-%d'%i),E(2)+.25+.62*i,-20,ln=.3,fo=.2);put(g('thud-0'),E(2)+.33+.62*i,-11,rate=.9,ln=.3,fo=.2)
put(g('water_pour-0'),ad+.3,-13,ln=E(3)-ad-.3,fi=.2,fo=.3)
la=at(3,'laughs');put(g('shorts/laugh'),la+.05,5,ln=1.72,fo=.25)   # his shoulders shake in the same beat (film.js)
for i in range(3):put(g('cord-%d'%i),E(3)+.02+.30*i,-16,ln=.4,fo=.2)
pumps(E(3)+.3,la-.1,-17);pumps(la-.1,E(4)-.2,-30)
# the couch, the stairs, the lever, the water
co,cu,le=at(4,'couch'),at(4,'cuts'),at(4,'lets')
for i in range(5):put(g('footstep-%d'%i),E(4)+.35+.25*i,-14,rate=.8,ln=.2,fo=.1);put(g('creak-%d'%(i%2)),E(4)+.35+.25*i,-25,ln=.2,fo=.1)
put(g('thud-0'),co+.42,-9,rate=.7,ln=.5,fo=.3);put(g('fabric-1'),co+.42,-16,ln=.4,fo=.2)
put(g('lid-0'),at(4,'power')-.12,-10,ln=.3,fo=.15);put(g('metal_hit-0'),at(4,'power')-.12,-18,ln=.3,fo=.2)
put(g('water_pour-0'),le,-13,rate=.85,ln=E(5)-le,fi=.2,fo=.3)
for i in range(4):put(g('footstep-%d'%i),E(5)+.05+.27*i,-18,ln=.2,fo=.1)
splash(at(5,'swimming')+.1,-17,1.3);put(g('drip-0'),at(5,'asking'),-18)
# the river spills over
river(E(6)-.2,E(7),-9);splash(at(6,'spills'),-10,.8);put(g('wind-0'),E(6)-.2,-22,ln=E(8)-E(6),fi=.3,fo=.3)
pumps(E(7),at(7,'yells')-.1,-14);pumps(at(7,'yells')-.1,at(7,"how's"),-24);river(at(7,'yells')-.2,at(7,"how's")+.2,-20);put(g('drip-1'),at(7,"how's")+.6,-15)
# the wall gives way
ck=at(8,'crack')
crack(ck-.3,-7);put(g('creak-1'),ck-.2,-15,rate=.6,ln=1,fo=.4)
for i in range(6):crack(ck-.1+.19*i,-14-i,1.1)
put(g('crickets-0'),E(9)-.2,-27,ln=E(11)-E(9),fi=.3,fo=.2);put(g('clocktick-0'),E(9)+.05,-19,ln=1.0,fo=.2)
put(g('debris-0'),at(9,'finger'),-19,ln=.6,fo=.3)
bu=at(9,'bulging');put(g('creak-0'),bu-.35,-9,rate=.45,ln=1.4,fo=.5);put(g('quake-0'),bu-.3,-15,ln=1.7,fi=.2,fo=.6);crack(bu,-8,.7);put(g('debris-1'),bu+.15,-15,ln=.8,fo=.4)
put(g('quake-1'),at(10,'pressing')-.2,-17,ln=1.3,fi=.2,fo=.4)
lo=at(10,'loaded');put(g('truck-0'),lo-.3,-9,ln=E(11)-lo+.15,fi=.15,fo=.2);put(g('creak-1'),at(10,'truck'),-12,rate=.5,ln=.7,fo=.3)
# the cans
em,fo_=at(11,'empty'),at(12,'folds')
put(g('tap-0'),em-.1,-17,ln=.2,fo=.1)
def can(t,db):   # thin tin buckling: short bright ringing clicks
  q=np.random.RandomState(int(t*10))
  for i in range(9):
    n=int(.09*SR);u=np.arange(n)/SR;x=sum(np.sin(2*np.pi*f0*u+q.rand()*6) for f0 in q.uniform(900,5200,5))*np.exp(-u*55)+q.randn(n)*np.exp(-u*160);put(x,t+.055*i+q.uniform(0,.02),db-q.uniform(0,6),fi=.001,fo=.02)
can(fo_-.12,-9);put(g('metal_hit-1'),fo_,-20,rate=1.8,ln=.2,fo=.1)
put(g('creak-0'),at(12,'full'),-20,rate=1.5,ln=.5,fo=.2);put(g('thud-0'),at(12,'one')+.15,-15,rate=1.6,ln=.15,fo=.08)
# the arrows, the guide, the river goes, his pump
put(g('water-0'),E(13)-.1,-19,ln=E(14)-E(13),fi=.3,fo=.3)
for i in range(4):put(g('thud-0'),at(13,'pushes')-.05+.09*i,-14,rate=1.3+.1*i,ln=.2,fo=.12);put(g('thud-0'),at(13,'barely')-.05+.09*i,-15,rate=1.0+.08*i,ln=.2,fo=.12)
put(g('paper-0'),at(14,'guides')-.35,-13,ln=.5,fo=.2);river(at(14,"don't")-.1,E(15)-.2,-19);put(g('birds-0'),E(15)-.4,-24,ln=DUR-E(15)+.4,fi=.4,fo=.2)
put(g('cord-1'),E(15)-.1,-16,ln=.4,fo=.2);pumps(E(15)+.25,at(15,'and')-.1,-17,1.4)
put(g('drip-0'),at(15,'and')+.1,-15);put(g('drip-1'),at(15,'straight')-.2,-16)
al=at(16,'also');pumps(E(16)-.1,al,-14);pumps(al,DUR,-23)
put(g('debris-2'),al+.25,-16,ln=.8,fo=.4);put(g('creak-0'),at(16,"it's")-.15,-16,rate=.6,ln=.9,fo=.4);put(g('pot-0'),at(16,'down')+.05,-13,ln=.5,fo=.3)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (at(1,'river')-.0,so-.35,own-.2,E(2)-.2,ad-.3,ad+.4,E(3)-.3,la-.3,at(3,'tomorrow')-.1,E(4)-.25,co-.45,cu-.25,le-.3,E(5)-.35,E(6)-.35,at(6,'two')-.4,E(7)-.4,at(7,'yells')-.35,at(7,"how's")-.05,E(8)-.2,E(9)-.25,bu-.45,E(10)-.25,E(11)-.35,at(12,'now')-.1,E(13)-.35,at(13,'his')-.2,E(14)-.35,at(14,"don't")-.45,E(15)-.4,at(15,'and')-.45,at(15,'straight')-.35,E(16)-.4,al-.4,at(16,"it's")-.45):wh(t,.5,-21)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.75*((tm>ck-.4)&(tm<ck+1.2))-.6*((tm>E(9)-.1)&(tm<E(11)-.2))-.7*((tm>at(16,"it's")-.2)&(tm<at(16,'down')));mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music steps back for the crack, the night and the last joke
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
