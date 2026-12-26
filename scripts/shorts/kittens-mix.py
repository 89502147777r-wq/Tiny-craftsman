# The sound of «The raccoon and the kittens»: python3 scripts/shorts/kittens-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/kittens/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[19][1]+.7;N=int(DUR*SR);E=lambda n:L[n][0]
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
def day(a,b,db=-23,k=0):put('birds-%d'%k,a,db,ln=b-a,fi=.2,fo=.4)
def straw(t,ln=.5,db=-18):put('fabric-0',t,db,rate=1.7,ln=ln,fi=.05,fo=.2)
CO,CB,KI,CA='shorts/raccoon','shorts/raccoon-cubs','shorts/kitten','shorts/meow'
# 1-2: the night, the kittens, the raccoon comes
night(0,E(3)-.1,-22);put(KI,0,-8,rate=1.05,ln=.8,fo=.2);put(KI,1.35,-13,rate=1.2,ln=.6,fo=.2);steps(.3,at(1,'porch'),-19,.24);straw(at(1,'porch')-.2,.7,-15);put(CO,at(1,'last')-.35,-13,rate=.8,ln=.8,fo=.2);put(KI,at(1,'till'),-14,rate=1.3,ln=.5,fo=.2)
for t in (at(2,'because'),at(2,'wide')):put('fabric-1',t,-19,rate=2.4,ln=.16,fo=.08);put('fabric-1',t+.24,-19,rate=2.5,ln=.16,fo=.08)
put('plank-1',at(2,'any'),-15,rate=.9,ln=.3,fo=.2);straw(at(2,'enough'),.8,-17)
# 3: she carries them
day(E(3)-.1,E(4)-.1);steps(E(3)+.1,at(3,'wall'),-22,.17,1.7);put('plank-0',E(3)+.78,-17,rate=1.2,ln=.25,fo=.15);put(KI,at(3,'one')+.15,-11,rate=1.15,ln=.7,fo=.2);put(KI,at(3,'unfinished'),-14,rate=1.3,ln=.5,fo=.2);straw(at(3,'crack'),.9,-14)
# 4-6: the hand in the slot
night(E(4)-.15,at(6,'sunrise')+.2,-22);steps(E(4),at(4,'finds')+.7,-20,.27,1.2);put(CA,at(4,'mother'),-20,rate=.9)
re_=at(5,'reaches')
for i in range(7):put('fabric-1',re_-.1+.40*i,-15,rate=1.5+.1*(i%3),ln=.26,fo=.12);put('chisel-%d'%(i%5),re_+.06+.41*i,-20,rate=1.7,ln=.12,fo=.08)
put(KI,re_+.35,-11,rate=1.35,ln=.6,fo=.2);put(KI,at(5,'finger')+.1,-10,rate=1.45,ln=.55,fo=.2);put(CO,at(5,'away')+.15,-14,rate=.9)
put('plank-2',at(6,'head')+.05,-11,rate=.8,ln=.3,fo=.2);put('creak-0',at(6,"won't"),-15,rate=1.2,ln=.6,fo=.2);put('plank-1',at(6,'fit'),-13,rate=.9,ln=.3,fo=.2);put(CO,at(6,'fit')+.18,-10,rate=.95)
day(at(6,'sunrise')-.2,E(8)-.2,-22,1);steps(at(6,'goes')-.2,at(6,'only'),-20,.27,1.2);steps(at(6,'where'),E(7)+.2,-22,.27,1.2)
# 7: licking
put('shorts/cat-lick',E(7)+.15,-7,ln=E(8)-E(7)-.3,fi=.15,fo=.3);put(KI,at(7,'every'),-19,rate=1.1,ln=.6,fo=.2)
# 8: he passes by
night(E(8)-.25,E(9)+.6,-21);steps(E(8),at(8,'stop')+.5,-17,.27,1.15)
# 9-11: the rain, the gutter, the neighbour
put('thunder-0',E(9)-.05,-9,ln=3.2,fi=.02,fo=1.2);put('rain-0',E(9)+.05,-12,ln=E(12)-E(9)+.3,fi=.4,fo=.5);po=at(10,'pours');put('water-0',E(10)+.3,-19,ln=po-E(10),fi=.4,fo=.3);put('water-0',po,-9,rate=.85,ln=at(11,'gutter')-po+.1,fi=.15,fo=.3)
for i in range(4):put('drip-%d'%(i%2),po+.3+.2*i,-14,rate=1.1+.1*i)
put(KI,at(10,'wall'),-9,rate=1.3,ln=.7,fo=.2);gu,pi=at(11,'gutter'),at(11,'pipe')
put('metal_hit-0',gu,-13,rate=1.2,ln=.4,fo=.25);put('pipe-0',pi+.04,-10,ln=.6,fo=.3)
for i in range(3):put('screwdriver-0',gu+.12+.15*i,-20,rate=1.7,ln=.12,fo=.05)
nb=at(11,'neighbor');put('water_pour-0',at(11,'rain')+.1,-15,rate=1.2,ln=nb-at(11,'rain'),fi=.2,fo=.1);put('water_pour-0',nb-.05,-7,rate=.9,ln=.75,fi=.02,fo=.3)
# 12-13: up the pipe; the squeak; the board
night(E(12)+.25,E(14)-.2,-22)
for i in range(9):put('pipe-1' if i%2 else 'pipe-0',at(12,'pipe')-.5+.17*i,-19,rate=1.6+.15*(i%3),ln=.12,fo=.07)
put('plank-0',at(12,'sits')-.02,-14,rate=.9,ln=.25,fo=.15);sq=at(13,'squeak');put(KI,sq-.02,-3,rate=1.45,ln=.7,fo=.2)
pu=at(13,'pulling')
for i,d in enumerate((.02,.36,.72)):put('creak-%d'%(i%2),pu+d-.04,-11,rate=1.1+.1*i,ln=.3,fo=.12);put('wood_crack-%d'%i,pu+d,-9,rate=1.1,ln=.32,fo=.2)      # the three jerks of film.js
put(CO,at(13,'boards'),-11,rate=.85)
# 14-15: they have grown
day(E(14)-.2,E(18)-.2,-22);ru,cl=at(14,'run'),at(14,'climb');steps(E(14)+.1,cl,-20,.12,2.0);put(KI,at(14,'weeks')+.1,-12,ln=.8,fo=.2)
for i in range(5):put('chisel-%d'%i,cl-.15+.1*i,-19,rate=1.6,ln=.1,fo=.06)
put(KI,at(14,"don't"),-14,rate=1.1,ln=.7,fo=.2);put(CA,at(15,'moves')-.1,-12);steps(at(15,'moves'),at(15,'house')+.8,-20,.11,1.9);put('wind-0',at(15,'something'),-21,ln=2.6,fi=.5,fo=.6)
for i in range(3):put('tap-0',at(15,'seven')+.16*i,-22,rate=1.5,ln=.1,fo=.05)
# 16-17
put(CO,at(16,'guards')+.15,-12,rate=.95);c16=at(16,'climb')
for i in range(4):put('fabric-1',c16-.55+.262*i,-20,rate=2,ln=.2,fo=.1);put('plank-%d'%(i%3),c16+.36+.262*i,-14,rate=1.6+.1*i,ln=.14,fo=.08)      # up over the sill, down on the boards: O16 of film.js
put(KI,c16+.35,-10,rate=1.1,ln=.7,fo=.2);put(CO,at(17,'gives')+.05,-13,rate=.75);steps(at(17,'gives')+.3,at(17,'under'),-18,.25,1.15);put('turf-0',at(17,'under')+.26,-13,ln=.4,fo=.2);straw(at(17,'porch')+.1,.6,-16)
# 18-19
day(E(18)-.2,E(19),-22,1);put(CA,at(18,'house'),-10);put(KI,at(18,'five')+.15,-10,rate=1.05,ln=.9,fo=.2);night(E(19)-.2,DUR,-22);put(CB,at(19,'raccoon')+.5,-9,fi=.1,fo=.3);straw(E(19)+.2,.6,-18)
def wh(t,d=.55,db=-21):
  global fx
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;x/=np.abs(x).max();i=max(0,int(t*SR));fx[i:i+n]+=x*10**(db/20)
for t in (E(2)-.3,E(3)-.2,E(4)-.35,at(6,'head')-.2,at(6,'sunrise')-.2,E(7)-.25,E(8)-.3,E(9)-.25,po-.35,E(11)-.15,at(11,'rain')-.1,E(12)-.1,E(14)-.3,at(15,'house'),at(16,'raccoon')-.1,c16-.3,E(17)-.2,E(18)-.35,E(19)-.3):wh(t)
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
hit(at(1,"won't"),-6);pulse(E(4)+.1,at(5,'finger'),-12);rise(at(5,'finger')-1.2,at(6,'head')-.10,-13);hit(at(6,'head')+.05,-4);hit(E(9),-6,1.8);pulse(at(12,'sits'),sq-.55,-12,.8,.5);rise(at(12,'above'),sq-.46,-13);hit(pu,-4);hit(at(16,'raccoon'),-9,.9);hit(at(19,'raccoon')-.02,-7)
if '--plain' in sys.argv:tn[:]=0
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=np.ones(N)
def quiet(a,b,k):env[(tm>a)&(tm<b)]=k      # the march steps back where the voice drops: the raccoon at the slot, above them, the squeak
quiet(E(4)-.1,at(6,'sunrise'),.35);quiet(E(8),E(9)+.4,.55);quiet(E(12),E(14)-.1,.35);quiet(sq-.35,pu-.1,.05)
mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck);k=.38;tn=tn[:N]*(.7+.3*duck)*1.0;o=v+fx*k*2+mu*1.9+tn
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9+tn)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR);subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
