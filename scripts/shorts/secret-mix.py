# The sound of «A secret room behind a bookcase»: python3 scripts/shorts/secret-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/secret/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[19][1]+.5;N=int(DUR*SR);E=lambda n:L[n][0]
def at(n,w,k=0):return [a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w][k]
def g(f):return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',A+f+'.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout,np.float32).copy()
fx=np.zeros(N+SR*4)
def put(f,t,db=0,rate=1,ln=None,fi=.01,fo=.05,ss=0):
  x=g(f)[int(ss*SR):]
  if rate!=1:x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
  if ln:n=int(ln*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]
  x=x/max(1e-6,np.abs(x).max());a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=max(0,int(t*SR));x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
def steps(a,b,db=-22,every=.27,rate=1.4,f='footstep'):
  k=0;t=a
  while t<b:put('%s-%d'%(f,k%5),t,db-2*(k%2),rate=rate,ln=.11,fo=.06);t+=every;k+=1
def night(a,b,db=-24):put('crickets-0',a,db,ln=b-a,fi=.15,fo=.4)
# 1-2: the door is broken in, the torches, the door in the wall is seen
night(0,E(13)-.1,-23);put('wood_crack-0',0,-3,rate=.85,ln=.6,fi=.002,fo=.3);put('door-0',.02,-6,ln=.6,fi=.002,fo=.3);steps(.35,at(1,'hide'),-18,.22,1.2);put('stone-0',at(1,'fake')-.06,-12,ln=.35,fo=.2);put('trowel_tap-0',at(1,'fake')+.12,-15,ln=.2,fo=.1);steps(at(1,'walk'),at(1,'past')+.3,-20,.3,1.1);put('tap-0',at(2,'door'),-16,ln=.15,fo=.08)
# 3-5: the bookcase rolls in, the red book, the arc, sanding, hinges, spring, seal
put('creak-1',E(3),-19,rate=1.5,ln=.8,fo=.2);put('drill-0',E(3)+.02,-25,rate=.5,ln=at(3,'hides')-E(3),fi=.08,fo=.1);put('plank-0',at(3,'hides')+.04,-10,rate=.7,ln=.35,fo=.2);put('gate_latch-0',at(3,'opens')-.05,-9,ln=.3,fo=.15);put('creak-0',at(3,'opens')+.05,-14,rate=1.1,ln=.6,fo=.2);steps(at(4,'hidden')+.1,at(4,'hidden')+.8,-20,.24,1.2);put('chisel-1',at(4,'wheels'),-15,rate=.6,ln=at(4,'scratch')+.35-at(4,'wheels'),fi=.05,fo=.15);steps(at(4,'scratch')+.2,at(4,'points'),-18,.3,1.1)
for i in range(5):put('plaster-0',E(5)+.02+.26*i,-14,rate=1.6,ln=.2,fi=.04,fo=.08)
put('screwdriver-0',at(5,'hinges')-.05,-15,ln=.35,fo=.1);put('creak-1',at(5,'spring')+.12,-16,rate=1.4,ln=.75,fo=.1);put('plank-1',at(5,'spring')+.90,-9,rate=.8,ln=.3,fo=.2);put('tape-0',at(5,'seal')+.15,-15,ln=.8,fo=.15)
# 6-9: no air, the pipe, the sneeze, the roof
steps(E(6)+.05,E(6)+.9,-19,.3,1.1);put('pipe-0',at(7,'run')+.05,-13,ln=.45,fo=.2);put('pipe-1',at(7,'pipe')+.25,-9,ln=.5,fo=.3);put('wind-0',at(7,'pipe')+.35,-19,rate=1.4,ln=E(8)-at(7,'pipe'),fi=.2,fo=.3);steps(at(8,'carries'),at(8,'one'),-18,.3,1.1)
sn=at(8,'sneeze');put('shorts/sneeze',sn-0.60,-2,fo=.1);put('metal_hit-0',sn+.12,-19,rate=.8,ln=.5,fo=.3)
put('pipe-0',at(9,'turn')-.02,-9,ln=.4,fo=.2);put('metal_hit-1',at(9,'up'),-15,ln=.35,fo=.2);put('tile_cut-0',at(9,'up')+.12,-20,ln=.45,fi=.05,fo=.15);put('pipe-1',at(9,'roof')+.02,-10,ln=.5,fo=.3)
# 10-12: they search and go; the handle; he pounds
steps(at(10,'search'),at(10,'nothing'),-18,.31,1.1);put('door-1',at(10,'leave')+1.25,-9,ln=.5,fo=.3)
for i in range(4):put('fabric-1',at(11,'only')+.17*i,-20,rate=1.6,ln=.15,fo=.08)
ho=at(12,'nobody')
put('shorts/scream',at(12,'scream')+.05,-9,ln=.75,fo=.3,ss=.4);put('shorts/scream-wall',ho-.15,-9,ln=1.1,fo=.4,ss=.4)      # from inside, then as it is heard on the lawn
for i in range(9):
  if E(12)-.02+.37*i<ho+.35:put('thud-0',E(12)-.02+.185*2*i,-9 if E(12)+.37*i<ho else -18,rate=1.5,ln=.16,fo=.1)
steps(at(12,'nobody')-.4,E(13)-.2,-21,.3,1.2,'turf' if False else 'footstep')
# 13: he breaks out; the hatch
b=at(13,'break')
put('birds-1',E(13)-.1,-20,ln=E(14)-E(13)-.2,fi=.3,fo=.4);put('metal_hit-0',E(13)+.35,-9,rate=.8,ln=.3,fo=.2);put('metal_hit-1',b,-6,rate=.8,ln=.3,fo=.2);put('collapse-0',b+.03,-6,ln=1.2,fo=.5)
for i in range(6):put('block-0' if i%2 else 'stone-0',b+.42+.11*i,-12,rate=1+.07*i,ln=.2,fo=.1)
put('gate_latch-0',at(13,'hatch')+.05,-10,ln=.3,fo=.15);put('plank-2',at(13,'hatch')+.45,-12,ln=.3,fo=.2)
# 14-16: they are back; the red book
night(E(14)-.25,DUR,-22);put('door-1',E(14)+.1,-8,ln=.5,fo=.3);steps(E(14)+.3,at(15,'scratch')+.3,-18,.31,1.1);steps(at(15,'and'),at(15,'sound')-.1,-22,.33,1.1);put('fabric-0',at(16,'pulls')+.1,-19,rate=1.4,ln=.5,fo=.2);put('gate_latch-0',at(16,'book')+.02,-4,ln=.35,fo=.2)
# 17-18: in and out; the bolt; the spring shuts it
put('creak-0',at(16,'book')+.12,-9,rate=1.0,ln=.7,fo=.2);steps(at(17,'walk')+.1,at(17,'back')+.7,-19,.27,1.2);put('fabric-1',at(17,'crawl')+.1,-15,ln=.5,fo=.2);put('plank-1',at(17,'bolt')-.12,-10,rate=1.2,ln=.25,fo=.15);put('gate_latch-0',at(17,'bolt')+.14,-5,rate=.9,ln=.35,fo=.2)
sh=at(18,'behind')-.16;put('creak-1',at(18,'spring')+.15,-12,rate=1.5,ln=max(.3,sh-at(18,'spring')-.2),fo=.05);put('door-0',sh-.02,-2,rate=.75,ln=.8,fi=.002,fo=.4)
t=at(18,'never')
while t<DUR:put('thud-0',t,-11 if t>E(19)-.1 else -15,rate=1.4,ln=.17,fo=.1);t+=.21
put('shorts/laugh',E(19)-.45,-14,ln=1.2,fo=.4)
def siren(a,b,db):
  n=int((b-a)*SR);u=np.arange(n)/SR;f=np.where((u*1.55)%1<.5,620,830);x=np.tanh(1.5*np.sin(2*np.pi*np.cumsum(f)/SR));x=np.convolve(x,np.ones(30)/30,'same')*np.minimum(1,u/.4)*np.minimum(1,(b-a-u)/.12);i=int(a*SR);fx[i:i+n]+=x*10**(db/20)
siren(E(19)-.35,DUR,-17)
def wh(t,d=.55,db=-21):
  global fx
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;x/=np.abs(x).max();i=max(0,int(t*SR));fx[i:i+n]+=x*10**(db/20)
for t in (E(2)-.25,E(3)-.25,at(3,'red')-.2,E(4)+.3,E(5)-.25,at(5,'spring'),E(6)-.1,E(7)-.2,at(8,'one')-.1,E(9)-.2,at(9,'up')-.2,at(10,'search')-.1,at(11,'handle')-.2,E(12)-.15,at(12,'hears')-.3,b-.4,E(14)-.2,at(14,'come'),at(15,'and')-.1,at(16,'pulls')-.4,at(17,'walk')-.1,at(17,'out')-.2,at(18,'spring')-.1,E(19)-.2):wh(t)
# tension and turns (the owner, 2026-12-26; both fox films do it), all synthesised here: hit on a turn, riser into it, low pulse under a threat, off when it ends. Harmonics up to 400 Hz: a phone plays nothing below 150
def lay(x,t,db):
  i=max(0,int(t*SR));x=x[:len(fx)-i];tn[i:i+len(x)]+=x/np.abs(x).max()*10**(db/20)
tn=np.zeros(len(fx));sat=lambda x,k:np.tanh(x*k)
def hit(t,db=-5,d=1.3):
  n=int(d*SR);u=np.arange(n)/SR;ph=2*np.pi*np.cumsum(46+70*np.exp(-u/.05))/SR;nz=np.convolve(np.random.RandomState(7).randn(n),np.ones(24)/24,'same');lay((sat(np.sin(ph)+.45*np.sin(2*ph)+.35*np.sin(4*ph)*np.exp(-u/.25),1.6)*np.exp(-u/.34)+nz*1.6*np.exp(-u/.045))*np.minimum(1,u/.004)*np.minimum(1,(d-u)/.2),t,db)
def rise(a,b,db=-12):      # ends dead on b: the hole before the event is what is heard
  n=int((b-a)*SR);u=np.arange(n)/n;f=170*2**(1.5*u);ph=2*np.pi*np.cumsum(f)/SR;w=np.sin(ph)+np.sin(ph*1.06)+.5*np.sin(ph*2.01);lay(w*(.65+.35*np.sin(2*np.pi*np.cumsum(5+9*u)/SR))*u**2.2*np.minimum(1,(1-u)*n/SR/.03),a,db)
def pulse(a,b,db=-12,e0=.95,e1=.55):      # two beats like a heart, quicker towards b
  t=a
  while t<b-.25:
    for o,k in ((0,0),(.17,-4)):
      n=int(.24*SR);u=np.arange(n)/SR;lay(sat(np.sin(2*np.pi*(58+40*np.exp(-u/.03))*u)+.5*np.sin(2*np.pi*150*u),1.7)*np.exp(-u/.06)*np.minimum(1,u/.004),t+o,db+k)
    t+=e0+(e1-e0)*(t-a)/(b-a)
hit(0,-4);hit(at(2,'see'),-7,.9);pulse(at(8,'one')-.9,sn-.35,-12,.7,.5);rise(at(8,'carries'),sn-.42,-13);hit(at(11,'only'),-5);hit(E(14)+.05,-6,1.6);pulse(at(15,'they'),at(16,'pulls'),-12,.85,.5);rise(at(16,'one'),at(16,'red')-.02,-13);hit(sh,-3,1.6)
if '--plain' in sys.argv:tn[:]=0
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=np.ones(N)
def quiet(a,b,k):env[(tm>a)&(tm<b)]=k      # the march steps back where the voice drops: the sneeze, the ear at the pipe, the red book
quiet(at(8,'one')-.1,sn+.6,.35);quiet(E(12),E(13)-.1,.5);quiet(E(15),at(16,'pulls'),.4);quiet(at(16,'pulls'),at(17,'walk')-.1,.05)
mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck);k=.38;tn=tn[:N]*(.7+.3*duck)*1.0;o=v+fx*k*2+mu*1.9+tn
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9+tn)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR);subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
