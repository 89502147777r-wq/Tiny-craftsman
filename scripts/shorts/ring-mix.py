# The sound of the film of the ring in the lake: python3 scripts/shorts/ring-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/ring/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[17][1]+.55;N=int(DUR*SR)
def at(n,w,k=0): return [a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w][k]
def g(f): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',A+f+'.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).copy()
fx=np.zeros(N+SR*4)
def put(x,t,db=0,rate=1,ln=None,fi=.01,fo=.05,ss=0):
  x=x[int(ss*SR):]
  if rate!=1:x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
  if ln:n=int(ln*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]
  x=x.copy();x/=max(1e-6,np.abs(x).max());a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=max(0,int(t*SR));x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
E=lambda n:L[n][0]
def splash(t,db=-12,rate=1):put(g('water_pour-0'),t,db,rate=rate,ln=.55,fo=.4);put(g('drip-%d'%(int(t*10)%2)),t+.12,db-4,rate=.8)
def wood(t,db=-9,rate=1):put(g('stone-%d'%(int(t*10)%4)),t,db,rate=.8*rate,ln=.25,fo=.14)
def steel(t,db=-9,rate=.7):put(g('gate_latch-%d'%(int(t*13)%3)),t,db,rate=rate,ln=.35,fo=.2);put(g('thud-0'),t,db-1,rate=.8,ln=.3,fo=.2)
def wh(t,d=.5,db=-21):
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);put(np.fft.irfft(X,n)*np.hanning(n)**1.5,t,db)
def nail(t,db=-10,rate=.9):put(g('hammer_nail-%d'%(int(t*17)%5)),t,db,rate=rate,ln=.2,fo=.12)
def block(t,db=-10,rate=.9):put(g('block-%d'%(int(t*11)%5)),t,db,rate=rate,ln=.3,fo=.15)
def dig(t,db=-10,rate=1):put(g('shovel_dig-%d'%(int(t*13)%6)),t,db,rate=rate,ln=.45,fo=.2)
def earth(t,db=-8,ln=.7,rate=1):put(g('soil_pour-0'),t,db,rate=rate,ln=ln,fi=.02,fo=ln*.5)
def pop(t,db=-7,rate=.8):put(g('soil_dump-0'),t,db,rate=rate,ln=.6,fo=.35);put(g('thud-0'),t,db-2,rate=.6*rate,ln=.3,fo=.2)
def step(t,n,dt=.2,db=-17,rate=1):
  for i in range(n):put(g('footstep-%d'%(i%5)),t+dt*i,db,rate=rate,ln=.13,fo=.07)
def drop(t,db=-6,rate=1):put(g('flood-0'),t,db,rate=1.3*rate,ln=.9,fi=.005,fo=.7);splash(t,db-3,.8*rate)
def pile(t,db=-8):put(g('metal_hit-%d'%(int(t*10)%2)),t,db,rate=.55,ln=.45,fo=.3);put(g('thud-0'),t,db-1,rate=.6,ln=.3,fo=.2)
# the ring falls; he dives; mud
put(g('birds-0'),0,-22,ln=4.2,fi=.02,fo=.5);put(g('pin-0'),.08,-12,rate=1.2);splash(1.10,-9,1.2);put(g('boil-0'),1.35,-17,rate=.6,ln=1.5,fi=.05,fo=.4);put(g('pin-0'),at(1,'lake')+.25,-11,rate=.8);put(g('thud-0'),at(1,'lake')+.25,-16,rate=.6,ln=.3,fo=.2)
put(g('birds-1'),at(1,'she'),-19,ln=1.4,fi=.1,fo=.3);step(E(2)-.1,2,.17,-12);dv=at(2,'dives')+.42;drop(dv,-4,.8);put(g('boil-0'),dv+.1,-10,rate=.55,ln=E(3)-dv-.2,fi=.05,fo=.4);earth(at(2,'feet'),-14,1.4,.6);drop(E(3)-.24,-7,1.1);step(E(3)+.16,1,.2,-9)
# the pump and the creek
mv=at(3,'move');put(g('cord-0'),E(3)-.05,-11,ln=.4,fo=.1);put(g('pump-0'),E(3)+.2,-13,ln=at(4,'pump')+.7-E(3)-.2,fi=.2,fo=.5);cr=at(4,'creek');put(g('waves-0'),cr-.3,-9,ln=1.9,fi=.3,fo=.4);put(g('water_pour-0'),mv+.1,-15,ln=1.2,fi=.2,fo=.3);put(g('birds-1'),E(5),-22,ln=5,fi=.4,fo=.5);put(g('wood_crack-0') if 0 else g('snap-0'),at(5,'hits')+.25,-12,ln=.2,fo=.1);wh(at(5,'only'),.6,-15)
for i in range(9):put(g('radtick-%d'%(i%3)),at(5,'one')-.35+.09*i,-20,ln=.06,fo=.03)
# the steel: a blow for every drop of the weight
s0=E(6)+.10;end=at(6,'square')+.15;h0=s0+.3*(end-s0);put(g('rebar-1'),s0-.1,-10,ln=.7,fo=.3)
for i in range(24):put(g('metal_hit-%d'%(i%2)),s0+.4*(end-s0)*i/23+.14,-17+i%3,rate=.9,ln=.2,fo=.12)
for j in range(8):pile(h0+(end-h0)*(j+.48)/8,-7+j%2)
for w in ('steel','locks','square'):steel(at(6,w),-9)
pm=at(6,'pumps');put(g('pump-0'),pm,-13,ln=E(8)-pm-.1,fi=.2,fo=.5);put(g('water_pour-0'),pm+.2,-12,ln=1.4,fi=.2,fo=.4)
for i in range(6):put(g('metal_hit-%d'%(i%2)),E(7)-.05+.17*i,-16,rate=1.3,ln=.14,fo=.09)
b=at(7,'bend');put(g('quake-1'),at(7,'still'),-13,ln=3.2,fi=.5,fo=.6)
for i,t in enumerate((at(7,'pushing'),at(7,'steel'),b-.05,b+.3)):put(g('creak-%d'%(i%2)),t,-8+i,rate=.42+.03*i,ln=.7,fo=.3)
put(g('metal_hit-0'),b,-7,rate=.4,ln=.9,fo=.6)
for w,k in (('jams',.3),('beams',.2),('wall',.1),('wall',.5)):t=at(8,w)+k;pile(t,-6);put(g('thud-0'),t,-7,rate=.5,ln=.4,fo=.3)
put(g('creak-0'),at(8,'holds')-.2,-13,rate=.5,ln=.4,fo=.2)
# the ring is right there; the bottom boils
put(g('drip-0'),E(9),-14);put(g('drip-1'),E(9)+.8,-15);put(g('pin-0'),at(9,'ring')-.05,-12,rate=1.5);bo=at(9,'starts');put(g('boil-0'),bo,-7,rate=.7,ln=E(11)-bo+.4,fi=.4,fo=.4);earth(bo+.4,-11,1.2,.8);put(g('water_pour-0'),at(10,'sneaking'),-12,rate=.7,ln=E(11)-at(10,'sneaking'),fi=.4,fo=.3);earth(at(10,'bringing'),-9,1.4,.9)
drop(E(11),-3,.75);put(g('flood-0'),E(11)+.05,-5,ln=2.3,fi=.05,fo=.6);splash(at(11,'pool')-.1,-9)
# concrete through the pipe
put(g('truck-0'),E(12)-.1,-13,ln=at(12,'under')-E(12)+1,fi=.3,fo=.6);put(g('backup-0'),E(12),-17,ln=.9,fo=.1);put(g('pipe-0'),at(12,'long')-.1,-8,ln=.6,fo=.3);po=at(12,'pours');put(g('concrete-0'),po+.1,-6,ln=E(13)-po,fi=.15,fo=.4);put(g('boil-0'),at(12,'under'),-15,rate=.5,ln=1.4,fi=.2,fo=.4);block(at(13,'plug'),-7,.55)
p3=at(13,'pumps');put(g('pump-0'),p3-.1,-13,ln=at(13,'bone')-p3+.3,fi=.2,fo=.4);put(g('water_pour-0'),p3+.1,-13,ln=1.8,fi=.2,fo=.4)
for i in range(4):put(g('metal_hit-%d'%(i%2)),at(13,'bone')-1.0+.15*i,-16,rate=1.35,ln=.14,fo=.09)
step(at(13,'bone')-.4,3,.17,-12);step(at(14,'built')+.2,8,.2,-13);put(g('birds-0'),E(14),-20,ln=3,fi=.2,fo=.5)
rm=at(15,'remembers');put(g('drip-0'),at(15,'looks')+.4,-12);put(g('pin-0'),at(15,'under'),-9,rate=.7);put(g('thud-0'),rm,-7,rate=.45,ln=.8,fo=.6)
for i in range(4):put(g('metal_hit-%d'%(i%2)),E(16)-.45+.11*i,-15,rate=1.35,ln=.12,fo=.08)
step(at(16,'wife')-.1,9,.27,-9,1.1);put(g('creak-1'),at(16,'walking'),-13,rate=1.1,ln=.3,fo=.15);put(g('birds-1'),E(16),-19,ln=DUR-E(16),fi=.2,fo=.05);wh(at(17,'tell')-.1,.6,-16)
hit=E(11);sg=rm;st=-9

for t in [E(n)-.2 for n in range(2,18)]:wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=1-.6*((tm>st-.8)&(tm<st+.4))-.8*((tm>hit-.1)&(tm<hit+.9))-.5*((tm>sg-1)&(tm<sg+.5));mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
