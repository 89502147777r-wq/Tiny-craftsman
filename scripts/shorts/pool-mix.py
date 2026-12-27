# The sound of the film of the locked pool: python3 scripts/shorts/pool-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/pool/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[15][1]+1.0;N=int(DUR*SR)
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
def dig(a,b):
  k=0
  for i in range(200):
    t=(i+.02)/2.35
    if a<=t<b:put(g('shovel_dig-%d'%(i%7)),t,-9,ln=.32,fo=.15);put(g('soil_pour-%d'%(i%2)),t+.62,-17,ln=.35,fo=.2)
def splash(t,db=-12,rate=1):put(g('water_pour-0'),t,db,rate=rate,ln=.55,fi=.01,fo=.4);put(g('drip-%d'%(int(t*10)%2)),t+.12,db-4,rate=.8)
def unroll(a,b,db=-13):put(g('fabric-0'),a,db,rate=.8,ln=b-a,fi=.03,fo=.15);put(g('sheet-0'),a,db-5,rate=.8,ln=b-a,fi=.05,fo=.2)
lk=at(1,'locked');put(g('birds-1'),0,-25,ln=E(5),fi=.05,fo=.4)
put(g('thud-0'),.14,-5,rate=1.15);put(g('snap-0'),.15,-9,rate=.8,ln=.2,fo=.1);put(g('creak-0'),0,-14,rate=1.6,ln=.15,fo=.08)   # the gate slams
put(g('gate_latch-0'),lk+.06,-7,ln=.4,fo=.15);put(g('snap-1'),lk+.08,-6,rate=1.5,ln=.15,fo=.08);put(g('tap-0'),lk+.09,-8,rate=1.4,ln=.15,fo=.08);put(g('waves-0'),0,-27,ln=E(3),fi=.1,fo=.4)
fi_,ju,wa,la=at(2,'fills'),at(2,'jumps'),at(3,'water'),at(3,'lands')
for i in range(80):
  t=(i+.02)/2.9
  if E(2)-.05<=t<fi_-.1:put(g('shovel_dig-%d'%(i%7)),t,-8,ln=.30,fo=.15);put(g('soil_pour-%d'%(i%2)),t+.4,-15,ln=.32,fo=.2)
put(g('watering-0'),fi_-.1,-13,ln=ju-fi_+.25,fi=.05,fo=.15);put(g('fabric-1'),ju-.02,-13,ln=.45,fo=.3)
put(g('water_pour-0'),at(3,'drank')-.5,-11,rate=.6,ln=wa-at(3,'drank')+.7,fi=.2,fo=.2)
put(g('concrete_splat-0'),la+.10,-3,rate=.75,ln=.5,fo=.25);put(g('thud-0'),la+.10,-10)
for i in range(6):put(g('concrete_splat-%d'%(i%2)),la+.35+.1*i,-19,rate=1.8,ln=.12,fo=.06)
sh=at(4,'sheet');unroll(at(4,'lays')-.1,sh+.25,-9);put(g('watering-0'),sh+.15,-15,ln=at(4,'stays')-sh-.1,fi=.1,fo=.2);splash(at(4,'stays')-.25,-15,1.2)
ni,sl=at(5,'overnight'),at(5,'slide');put(g('soil_pour-0'),sl-.08,-7,rate=.6,ln=.9,fi=.05,fo=.4);put(g('soil_pour-1'),sl+.1,-8,rate=.7,ln=.9,fi=.05,fo=.4);put(g('fabric-0'),sl,-11,rate=.7,ln=.6,fo=.2);splash(sl+.2,-9,.75)
for i in range(5):put(g('drip-%d'%(i%2)),at(5,'soaked')-.1+.17*i,-16,rate=.9+.1*i)
st,po=at(6,'steel'),at(6,'pours')
for i in range(18):put(g('stone-%d'%(i%4)),E(6)+.02+(st-.1-E(6))*i/18,-11-2*(i%3),rate=.85+.07*(i%4),ln=.22,fo=.12)
for i in range(3):put(g('rebar-%d'%i),st+.02+.12*i,-15,rate=1.1+.1*i,ln=.3,fo=.1)
put(g('concrete_splat-0'),po-.1,-10,rate=.6,ln=.6,fo=.3);put(g('concrete_splat-1'),po+.25,-11,rate=.65,ln=.6,fo=.3)
put(g('watering-0'),E(7)-.42,-13,ln=.9,fi=.1,fo=.25);fr,mv=at(7,'frog'),at(7,'moves')
put(g('birds-0'),at(7,'week')-.1,-20,ln=E(8)-at(7,'week'),fi=.2,fo=.3)
def croak(t,db):   # a frog: a rasp of short pulses, made here
  n=int(.26*SR);x=np.arange(n)/SR;y=np.sin(2*np.pi*(520+90*np.sin(x*12))*x)*(np.maximum(0,np.sin(2*np.pi*46*x))**4)*np.sin(np.pi*x/.26)**.5;put(y+.35*np.sin(2*np.pi*1180*x)*(np.maximum(0,np.sin(2*np.pi*46*x))**4)*np.sin(np.pi*x/.26),t,db)
croak(fr-.45,-15);splash(mv,-13,1.4);croak(mv+.18,-11);croak(mv+.46,-13)
pu,fl,bl=at(8,'pump'),at(8,'filter'),at(8,'blue');put(g('thud-0'),pu-.02,-10,rate=1.2);put(g('tap-0'),fl+.05,-12,ln=.2,fo=.1);put(g('pump-0'),fl,-16,rate=1.5,ln=E(9)-fl,fi=.1,fo=.3);put(g('water-0'),fl+.2,-17,ln=E(9)-fl,fi=.2,fo=.3)
ra=E(9)-.2;rn=g('rain-0');put(rn,ra,-10,ln=E(10)-ra+.05,fi=.3,fo=.4)
put(g('thunder-0'),at(9,'rains')-.1,-10,ln=2,fo=.8)
river(at(9,'washes')-.1,E(10)-.1,-13)
pm,sc=at(10,'pumps'),at(10,'scrub');pumps(pm-.1,sc,-13);put(g('water_pour-0'),pm,-15,rate=.7,ln=sc-pm,fi=.1,fo=.2)
nx,pp,bo=at(11,'night'),at(11,'pushes'),at(11,'boat')
for i in range(40):
  t=sc-.1+.285*i
  if t<pp-.1:put(g('rake-%d'%(i%6)),t,-17,rate=1.5,ln=.2,fi=.03,fo=.1)
for i in range(8):put(g('drip-%d'%(i%2)),at(11,'full')-.2+.2*i,-15,rate=.7+.08*i)
put(g('creak-0'),pp-.25,-6,rate=.55,ln=1.4,fi=.05,fo=.4);put(g('stone-0'),pp-.2,-8,rate=.5,ln=.8,fo=.4);river(pp-.2,E(12)-.1,-13);put(g('thud-0'),pp-.22,-7,rate=.6)
dr=at(12,'drains');put(rd('shorts/laugh'),at(12,'cheap')-.05,-19,ln=1.0,fo=.4);pumps(dr-.05,E(13)-.1,-14);put(g('water_pour-0'),dr,-16,rate=.7,ln=E(13)-dr,fi=.1,fo=.2)
va,le=at(13,'valve'),at(13,'lets')
for i in range(5):crack(E(13)-.08+.1*i,-9,.6)
for i in range(6):put(g('stone-%d'%(i%4)),E(13)+.60+.10*i,-13,rate=.9+.05*i,ln=.22,fo=.12)
put(g('tap-0'),va+.02,-9,rate=1.1,ln=.2,fo=.1);put(g('snap-1'),le,-12,rate=1.3,ln=.15,fo=.08);put(g('water-0'),le+.05,-11,ln=E(14)-le-.1,fi=.1,fo=.25)
for i in range(9):put(g('drip-%d'%(i%2)),le+.1+.17*i,-15,rate=1.2+.08*i)
for a,b in((ni,E(6)-.1),(nx-.2,E(12)-.1),(le,E(14)-.1)):put(g('crickets-0'),a,-24,ln=b-a,fi=.2,fo=.2)
mo=at(14,'morning');put(g('creak-0'),mo-.9,-9,rate=.5,ln=1.1,fi=.1,fo=.4);put(g('stone-1'),mo-.05,-7,rate=.5,ln=.7,fo=.4);put(g('birds-1'),E(14),-22,ln=DUR-E(14),fi=.4,fo=.4)
lo,ga=at(15,'lock'),at(15,'gate');put(g('gate_latch-0'),lo+.03,-7,ln=.4,fo=.15);put(g('snap-1'),lo+.05,-6,rate=1.5,ln=.15,fo=.08);put(g('tap-0'),lo+.06,-8,rate=1.4,ln=.15,fo=.08);j=ga+.05
for i in range(4):put(g('footstep-%d'%(i%5)),at(15,'other')+.05+.14*i,-15,rate=1.2,ln=.12,fo=.06)
splash(j+.55,-3,.8);splash(j+.6,-6,1.1);put(g('thud-0'),j+.55,-10,rate=.8)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (E(2)-.2,E(3)-.15,E(4)-.2,E(5)-.2,ni-.1,E(6)-.25,st-.2,E(7)-.4,E(8)-.2,bl-.4,E(9)-.25,E(10)-.2,E(11)-.2,E(12)-.25,dr-.3,E(13)-.2,va-.3,E(14)-.25,E(15)-.2):wh(t,.5,-21)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.75*((tm>ju-.05)&(tm<la+.6))-.6*((tm>pp-.4)&(tm<bo+.5));mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music steps back for the jump into the mud and for the pool coming up
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
