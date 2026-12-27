# The sound of «He only wanted one burger»: python3 scripts/shorts/nosy-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/nosy/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[20][1]+.5;N=int(DUR*SR);E=lambda n:L[n][0]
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
def wind(a,b,db,rate=1):put('wind-0',a,db,rate=rate,ln=b-a,fi=.12,fo=.25)
def dig(ts,db=-11,to=.42):
  for i,t in enumerate(ts):
    if t>=0:put('shovel_dig-%d'%(i%7),t,db,rate=1.25,ln=.34,fo=.12)
    if t+to>0:put('soil_dump-%d'%(i%4),max(0,t+to),db-3,rate=1.35,ln=.4,fo=.2)
def many(f,k,ts,db,rate=1,ln=.2,fo=.08):
  for i,t in enumerate(ts):put('%s-%d'%(f,i%k),max(0,t),db-(i%2),rate=rate*(1+.03*(i%3)),ln=ln,fo=fo)
lsp=lambda a,b,n:[a+(b-a)*i/max(1,n-1) for i in range(n)]
# the yard, then the shut room: birds stop when the walls are tight
put('birds-0',0,-23,ln=E(5),fi=.1,fo=.4);put('birds-1',E(7),-25,ln=at(12,'build')-E(7),fi=.3,fo=.5);put('crickets-0',at(12,'build'),-27,ln=at(14,'steel')-at(12,'build'),fi=.4,fo=.1)
# the grill: from frame 0; louder when it burns; indoors
put('fire-0',0,-12,ln=E(3),fi=.01,fo=.3);put('foam-0',0,-15,rate=1.5,ln=2.2,fi=.01,fo=.5);put('fire-0',E(3),-20,ln=E(4)-E(3)+.3,fo=.2);put('foam-0',at(4,'tells'),-11,rate=1.35,ln=E(5)-at(4,'tells')+.2,fi=.1,fo=.3);put('fire-0',E(8),-20,ln=E(11)-E(8),fi=.2,fo=.4)
# 2: boards one after another; the ladder
bs=lsp(at(2,'build')-.05+.14,at(2,'higher')-.05+.14,12);many('hammer_nail',8,bs,-9,1.1,.16);put('creak-1',at(2,'brings'),-13,rate=1.1,ln=.5,fo=.2);many('plank',3,[at(2,'ladder')-.25,at(2,'ladder')-.05,at(2,'ladder')+.12],-11,1.5,.16)
# 3: the lid slams on, board by board; the knothole
many('plank',3,lsp(at(3,'put')+.09,at(3,'roof')+.36,12),-9,1.0,.2);put('mallet-0',at(3,'knothole')-.03,-15,rate=1.8,ln=.15)
put('snap-0',at(4,'tells')-.02,-15,rate=1.4,ln=.15)
# 5: boards ripped off; blocks
put('wood_crack-0',at(5,'rip')-.02,-5,ln=.6,fo=.2);put('wood_crack-2',at(5,'rip')+.24,-7,ln=.5,fo=.2);put('collapse-1',at(5,'boards'),-8,ln=.9,fo=.4)
for a in (at(5,'lay')+.02,at(5,'solid')-.02,at(5,'concrete')-.05):put('stone-1',a+.38,-9,rate=.9,ln=.3,fo=.15)
many('block',5,lsp(at(5,'concrete')+.1,at(5,'block')+.25,9),-9,.95,.2)
# 6: the weight, the crack
put('creak-0',at(6,'weigh'),-13,rate=.5,ln=at(6,'patio')-at(6,'weigh'),fi=.1,fo=.2);put('snap-1',at(6,'patio')+.02,-9,rate=.8,ln=.2);put('stone-3',at(6,'cracks')-.02,-3,rate=.6,ln=.7,fo=.4);put('collapse-0',at(6,'cracks')+.02,-7,rate=.8,ln=1.2,fo=.6);many('debris',4,[at(6,'right')+.02,at(6,'down')+.05,at(6,'middle')],-13,1,.4,.2)
# 7: the trench, the pour, the walls again
dig([E(7)-.1+.52*i for i in range(9) if E(7)-.1+.52*i<at(7,'frost')+.05],-9,.25);put('concrete-0',at(7,'pour')-.05,-8,ln=at(7,'footing')-at(7,'pour')+.3,fi=.05,fo=.2);many('block',5,lsp(at(7,'footing')+.25,at(7,'over')+.35,14),-9,1,.18)
# 8: he knocks on the wall; the smoke, the cough
many('thud',1,[E(8)+.18+.196*2*i for i in range(3)],-10,1.6,.15);put('foam-0',at(8,'smoke'),-15,rate=.8,ln=E(9)-at(8,'smoke'),fi=.3,fo=.2)
def cough(t,db=-12,f=190):
  for k,o in ((1,0),(.7,.24)):
    n=int(.2*SR);u=np.arange(n)/SR;r=np.random.RandomState(int(t*100)).randn(n);X=np.fft.rfft(r);q=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((q-900)/600)**2)+.6*np.exp(-((q-2100)/500)**2);r=np.fft.irfft(X,n);r/=np.abs(r).max();x=(r+.5*np.sign(np.sin(2*np.pi*f*(1-.8*u)*u))*np.exp(-u/.05)*.5)*np.exp(-u/.055)*np.minimum(1,u/.004);i=int((t+o)*SR);fx[i:i+n]+=x/np.abs(x).max()*k*10**(db/20)
cough(at(8,"can't")-.32);cough(at(8,'burger')+.30)
# 9: the pipe comes down through the roof; the pull; 10: two bends, soot
put('circular-0',at(9,'run'),-14,ln=at(9,'chimney')-at(9,'run')+.1,fo=.1);put('pipe-0',at(9,'chimney')+.02,-7,ln=.5,fo=.2);put('metal_hit-1',at(9,'roof')+.02,-9,rate=.8,ln=.4,fo=.2);put('wind-0',at(9,'roof'),-13,rate=1.6,ln=.9,fi=.1,fo=.3);put('metal_hit-0',at(9,'looking')-.35,-12,rate=.7,ln=.3,fo=.2)
for w in ('bend','twice'):put('creak-0',at(10,w)-.05,-10,rate=1.7,ln=.3,fo=.1);put('metal_hit-0',at(10,w)+.18,-8,rate=.9,ln=.3,fo=.2)
put('foam-1',at(10,'soot')-.1,-6,rate=.8,ln=.7,fi=.005,fo=.4);put('thud-0',at(10,'soot')-.1,-7,rate=1.0,ln=.3,fo=.2);cough(at(10,'soot')+.36,-13,260)
# 11: the glass; the chewing is what she hears
put('glass-1',at(11,'wall')-.12,-10,ln=.35,fo=.2)
def chew(t,db):
  n=int(.15*SR);u=np.arange(n)/SR;r=np.random.RandomState(int(t*97)).randn(n);r*=(np.random.RandomState(int(t*53)).rand(n)>.90);X=np.fft.rfft(r);q=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((q-1300)/900)**2);x=np.fft.irfft(X,n)*np.hanning(n)**.6;i=int(t*SR);fx[i:i+n]+=x/np.abs(x).max()*10**(db/20)
for i in range(9):
  t=E(11)+.12+.24*i
  if t<at(11,'glass')-.1:chew(t,-13)
for i in range(7):
  t=at(11,'hear')+.05+.24*i
  if t<E(12)-.05:chew(t,-8)
# 12: sand; the inner walls
put('sand_pour-0',at(12,'fill')+.28,-9,ln=at(12,'build')-at(12,'fill')-.25,fi=.05,fo=.2)
for k,o in enumerate((0,.42,.2,.62)):put('plank-%d'%(k%3),at(12,'build')+o+.36,-8,rate=.7,ln=.35,fo=.2)
# 13-14: the crowbar, the wooden door, the steel one, four bolts, the cameras
put('metal_hit-0',at(13,'door')+.02,-9,rate=1.3,ln=.2,fo=.1);put('creak-0',at(13,'door')+.10,-8,rate=1.1,ln=.5,fo=.2)
put('wood_crack-0',at(13,'door')+.10,-7,ln=.35,fo=.15);put('wood_crack-2',at(13,'crowbar')+.02,-5,ln=.35,fo=.15);put('wood_crack-0',at(13,'crowbar')+.34,-4,rate=.9,ln=.5,fo=.2)
put('wind-0',E(14)+.02,-12,rate=1.5,ln=.45,fi=.1,fo=.2);put('plank-0',E(14)+.40,-6,rate=.7,ln=.35,fo=.2)
put('gate_open-0',at(14,'hang')-.10,-12,rate=.8,ln=.4,fo=.05);put('car_door-0',at(14,'steel')+.10,-3,rate=.7,ln=.8,fo=.4);put('metal_hit-1',at(14,'one')+.02,-3,rate=.9,ln=.7,fo=.4)
fo=at(14,'four');lk=at(14,'locks')+.28
for i in range(4):put('gate_latch-%d'%(i%3),fo+i*(lk-fo)/4+.05,-4,rate=.85,ln=.25,fo=.1)
# 15-16: the tunnel, the head through the floor, the bars, four buckets
dig([E(15)+.1+.36*i for i in range(7) if E(15)+.1+.36*i<at(15,'floor')],-9,.2);put('collapse-1',at(15,'dirt')-.02,-5,ln=.7,fo=.4);many('debris',4,[at(15,'dirt')+.05,at(15,'dirt')+.3],-11,1,.4,.2)
dig([E(16)+.05],-11,.25);put('pipe-0',at(16,'rebar')+.14,-7,rate=1.2,ln=.45,fo=.2);put('metal_hit-0',at(16,'rebar')+.17,-10,rate=1.3,ln=.25,fo=.1)
for t in (at(16,'pour')-.10,at(16,'concrete')+.12,at(16,'whole')-.10,at(16,'floor')-.02):put('concrete-0',t+.36,-7,rate=1.15,ln=.34,fi=.03,fo=.15);put('metal_hit-0',t+.10,-19,rate=1.6,ln=.1)
c0=at(14,'camera');c1=at(14,'corner')
for i in range(4):put('screwdriver-%d'%(i%2),c0+.05+i*(c1-c0)/4,-13,rate=1.7,ln=.2,fo=.08)
def beep(t,f=1250,db=-17,d=.07):
  n=int(d*SR);u=np.arange(n)/SR;i=int(t*SR);fx[i:i+n]+=np.sin(2*np.pi*f*u)*np.hanning(n)*10**(db/20)
for i in range(4):beep(at(17,'every')-.43+.09*i,1100+90*i)
# 15-17: a dead room; the bite; the salt
put('plank-1',at(17,'gone')+.78,-15,rate=.8,ln=.25,fo=.1);[chew(at(18,'bite')+.02+.23*i,-6) for i in range(5)]
for i in range(9):
  t=at(19,'needs')+.18*i
  if t<at(19,'salt')+.5:
    n=int(.07*SR);u=np.arange(n)/SR;x=np.random.RandomState(i).randn(n);X=np.fft.rfft(x);X[:int(4000*n/SR)]=0;x=np.fft.irfft(X,n)*np.exp(-u/.018);j=int(t*SR);fx[j:j+n]+=x/np.abs(x).max()*10**(-15/20)
put('metal_hit-0',at(20,'handing')+.05,-15,rate=.8,ln=.2,fo=.1)
steps(at(14,'camera')-.1,at(14,'camera')+.4,-22,.2,1.4)
def wh(t,d=.55,db=-21):
  global fx
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;x/=np.abs(x).max();i=max(0,int(t*SR));fx[i:i+n]+=x*10**(db/20)
for t in (at(1,'notice')+.1,E(2)-.1,at(2,'ladder')-.35,E(3)-.1,at(3,'knothole')-.45,at(4,'tells')-.1,E(5)+.1,at(5,'solid')+.1,at(6,'patio')-.15,at(6,'right')-.1,E(7)-.12,at(7,'start')-.1,E(8)-.12,at(9,'second')-.1,E(10)+.05,at(10,'see')-.2,E(11)-.05,at(11,'wall')-.2,E(12)-.1,at(12,'touches')-.3,E(13)-.05,at(14,'hang')-.1,at(14,'camera')-.2,E(15)-.12,at(15,'floor')-.1,E(16)+.05,at(17,'every')-.3,at(17,'gone')+.4,at(18,'voice')+.1,at(20,'who')):wh(t)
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
hit(at(1,'watching')-.02,-6,1.2);hit(at(3,'knothole')-.02,-7,1.);rise(at(6,'weigh'),at(6,'cracks')-.05,-13);hit(at(6,'cracks')-.02,-2,1.6);hit(at(9,'looking')-.35,-4,1.3);hit(at(13,'crowbar')+.30,-7,1.);hit(at(14,'steel')+.10,-5,1.2);pulse(E(15),at(15,'dirt')-.1,-12,.8,.5);hit(at(15,'dirt')-.02,-3,1.4);pulse(at(17,'shows'),at(18,'take')-.1,-11,.95,.60);hit(at(17,'gone')-.03,-4,1.5);rise(at(18,'voice'),E(19)-.10,-13);hit(E(19)-.05,-3,1.5)
if '--plain' in sys.argv:tn[:]=0
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=np.ones(N)
def quiet(a,b,k):env[(tm>a)&(tm<b)]=k      # the march steps back: dark, the plow
quiet(at(17,'shows'),E(19)+.1,.12);quiet(at(1,'notice'),E(2)-.1,.35);quiet(at(11,'hear'),E(12)-.1,.3)
mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck);k=.38;tn=tn[:N]*(.7+.3*duck)*1.0;o=v+fx*k*2+mu*1.9+tn
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9+tn)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR);subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
