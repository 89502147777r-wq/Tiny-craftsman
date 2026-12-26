# The sound of «They had until midnight»: python3 scripts/shorts/snow-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/snow/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[19][1]+.5;N=int(DUR*SR);E=lambda n:L[n][0]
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
TX={k:at(n,w) for k,n,w in [('snap',6,'snap'),('piles',6,'piles'),('grass',8,'grass'),('digs',8,'digs'),('road',14,'road'),('d2',14,'digs')]}
# the storm: outside loud, under the snow it is hushed
wind(0,E(4),-15);wind(E(4),E(5)+.2,-18);wind(E(5),E(6),-24,.8);wind(E(6),E(7),-21);wind(E(7),at(12,'whole'),-31,.7);wind(at(12,'whole'),E(14),-19);wind(E(14),at(15,'where'),-30,.7);wind(at(15,'where')-.1,E(16),-18);wind(E(16),E(19)-.1,-24);wind(E(19)-.1,DUR,-26)
# 1: the tree, the transformer, the street goes dark house by house
th=at(1,'crashes')+.12;put('wood_crack-1',0,-7,rate=.9,ln=.45,fo=.1);put('collapse-0',th-.03,-4,ln=1.1,fo=.5);put('wood_crack-0',th,-4,rate=.8,ln=.6,fi=.002,fo=.3);put('glass_break-0',th+.18,-14,ln=.5,fo=.3);put('snap-0',th+.1,-12,ln=.25,fo=.1);put('soil_dump-1',th+.75,-13,rate=.9,ln=.7,fo=.4)
def zap(t,d,db,s=3):
  n=int(d*SR);u=np.arange(n)/SR;r=np.random.RandomState(s);x=np.tanh(3*np.sin(2*np.pi*120*u))*(.4+.6*(np.convolve(r.randn(n),np.ones(400)/20,'same')>.3))+.8*r.randn(n)*(r.rand(n)>.93);x*=np.exp(-u/(d*.45))*np.minimum(1,u/.002);i=int(t*SR);fx[i:i+n]+=x/np.abs(x).max()*10**(db/20)
zap(th+.06,.55,-7);zap(th+.62,.18,-15,5);zap(th+.98,.14,-17,6)
w0,w1=at(1,'whole')+.05,at(1,'dark')-.05
for i in range(5):put('metal_hit-0',w0+(w1-w0)*i/4,-11,rate=.75-.05*i,ln=.12,fo=.07)
n=int(.9*SR);u=np.arange(n)/SR;x=np.sin(2*np.pi*np.cumsum(230*2**(-2.0*u/.9))/SR)+.5*np.sin(4*np.pi*np.cumsum(230*2**(-2.0*u/.9))/SR);i=int(w0*SR);fx[i:i+n]+=x*np.minimum(1,u/.05)*(1-u/.9)*10**(-15/20)
# 3: under the mat, the gust; 4: the blocks
steps(E(3)+.02,at(3,'trampoline')+.1,-17,.24,1.3,'turf');put('hurricane-0',at(3,'but')-.05,-11,ln=E(4)-at(3,'but'),fi=.25,fo=.2);put('creak-1',at(3,'blows'),-20,rate=.8,ln=.7,fo=.2)
put('saw-0',E(4)-.02,-17,rate=.8,ln=.45,fo=.15)
for i in range(7):put('block-%d'%(i%5),at(4,'walls')+.10+.36*i,-10-(i%2),rate=.85+.04*i,ln=.26,fo=.14)
# 5: warm and gone; 6: snow on top, the mat groans, the springs
put('fire-0',at(5,'warm')-.1,-23,ln=at(5,'but')-at(5,'warm'),fi=.3,fo=.2);dig([TX['piles']-.05+.52*i for i in range(6)],-11,.30);put('creak-0',at(6,'weighs'),-15,rate=.6,ln=at(6,'springs')-at(6,'weighs'),fi=.1,fo=.2)
sp0,sp1=at(6,'springs')+.05,TX['snap']+.55
def boing(t,db,f0=520):
  n=int(.5*SR);u=np.arange(n)/SR;x=np.sin(2*np.pi*np.cumsum(f0*(1+.35*np.sin(2*np.pi*17*u)*np.exp(-u/.16)))/SR)*np.exp(-u/.13)+.4*np.sin(2*np.pi*f0*2.76*u)*np.exp(-u/.05);i=int(t*SR);fx[i:i+n]+=x/np.abs(x).max()*10**(db/20)
for i in range(8):
  t=sp0+(.08+.12*i)/1.65*(sp1-sp0);boing(t,-9-(i%3)*2,430+70*(i*3%5))
  if i%2==0:put('snap-%d'%(i//2%2),t,-12,ln=.12,fo=.06)
# 7: the table; 8: the floor
put('plank-0',E(7)+.1,-17,rate=.8,ln=.3,fo=.1);put('chisel-1',at(7,'push'),-18,rate=.5,ln=at(7,'middle')-at(7,'push'),fi=.05,fo=.1);put('plank-1',at(7,'middle')+.02,-7,rate=.7,ln=.4,fo=.25);put('creak-0',at(7,'holds'),-17,rate=.8,ln=.45,fo=.2)
dig([TX['digs']-.28+.40*i for i in range(6) if TX['digs']-.28+.40*i<TX['grass']-.1],-10,.22);put('fabric-0',TX['grass']-.05,-15,ln=.5,fo=.2)
# 9: drops on the bed; 10: the pipe
for i in range(12):
  t=at(9,'water')+.15+.21*i+.05*(i%3)
  if t<at(10,'pushes'):put('drip-%d'%(i%2),t,-13-(i%3)*2,rate=1+.12*(i%4),ln=.25,fo=.12)
put('pipe-0',at(10,'pushes'),-12,ln=.4,fo=.2);put('rake-1',at(10,'pushes')+.05,-15,rate=.7,ln=.5,fo=.15);put('pipe-1',at(10,'through')+.08,-8,ln=.5,fo=.3);put('soil_dump-2',at(10,'through')+.14,-13,rate=1.4,ln=.45,fo=.2);put('foam-0',at(10,'let'),-23,rate=1.2,ln=.9,fi=.1,fo=.4)
# 11: the draft whistles; the block shuts it: silence and dark; 12: the lamp
wind(at(11,'makes')-.15,at(11,'door')+.1,-14,1.6);put('chisel-1',at(11,'blocks')-.1,-15,rate=.55,ln=.45,fo=.1);put('stone-0',at(11,'door')+.10,-5,rate=.75,ln=.45,fo=.3);put('gate_latch-0',at(11,'pitch')+.08,-17,rate=.7,ln=.2,fo=.1)
put('lid-0',at(12,'hangs')-.22,-8,rate=1.5,ln=.15,fo=.08);put('metal_hit-0',at(12,'flashlight')-.04,-20,rate=1.6,ln=.25,fo=.15)
# 13: they run, they knock; 14: all inside, the second room
for d,o in ((.24,0),(.27,.08),(.22,.13)):steps(E(13)+.25+o,at(13,'neighbors')+.6,-17,d,1.35,'turf')
kn=at(13,'knocking')
for i in range(4):put('thud-0',kn-.02+.3*i,-6,rate=1.7,ln=.15,fo=.08)
steps(E(14)+.3,at(14,'move')+.4,-21,.17,1.5);dig([TX['d2']-.1+.40*i for i in range(5) if TX['d2']-.1+.4*i<TX['road']-.2],-10,.22)
# 15-18: the plow comes, the shout under the snow, the broom, the brakes
def truck(a,b,d0,d1,rate=1.):
  x=g('truck-0');x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x);n=int((b-a)*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]/np.abs(x).max();u=np.linspace(0,1,n);i=int(a*SR);fx[i:i+n]+=x*10**((d0+(d1-d0)*u)/20)*np.minimum(1,u*n/SR/.1)*np.minimum(1,(1-u)*n/SR/.12)
truck(at(15,'exactly'),E(16),-26,-9);truck(E(16),E(17)+.1,-13,-11,.95);truck(E(17)+.1,at(18,'foot'),-19,-4,1.05);truck(at(18,'foot'),E(19)-.1,-15,-20,.75)
put('rake_loop-0',at(15,'snowplow'),-17,rate=.6,ln=E(16)-at(15,'snowplow'),fi=.3,fo=.2);put('shorts/scream-wall',at(16,'shouts')+.05,-10,ln=.8,fo=.3,ss=.4)
put('tape-0',at(17,'ties'),-15,ln=.6,fo=.15);put('fabric-1',at(17,'flashlight'),-17,ln=.35,fo=.1);steps(at(17,'broom')-.25,at(17,'pushes'),-19,.19,1.4,'turf');put('pipe-0',at(17,'pushes')+.1,-10,rate=1.2,ln=.4,fo=.2);put('pipe-1',at(17,'pipe')+.05,-9,rate=1.3,ln=.4,fo=.25)
st=at(18,'foot');put('grinder-0',st-1.3,-20,rate=1.9,ln=1.2,fi=.05,fo=.2);put('rake-2',st-1.3,-8,rate=.6,ln=1.25,fi=.05,fo=.3);put('soil_dump-3',st-.05,-9,rate=1.1,ln=.6,fo=.3);put('car_door-0',st+.30,-8,ln=.5,fo=.25);steps(st+.45,at(18,'asks'),-17,.27,1.2,'turf')
# 19: midnight, the whole street inside
put('clocktick-0',at(19,'freeze'),-13,ln=at(19,'midnight')-at(19,'freeze'),fo=.05)
def bell(t,db,f0=392):
  n=int(1.9*SR);u=np.arange(n)/SR;x=sum(a*np.sin(2*np.pi*f0*r*u)*np.exp(-u/d) for r,a,d in ((.5,.5,1.1),(1,1,.8),(1.19,.6,.6),(1.5,.4,.5),(2,.6,.4),(2.74,.3,.2)))*np.minimum(1,u/.003);i=int(t*SR);x=x[:len(fx)-i];fx[i:i+len(x)]+=x/np.abs(x).max()*10**(db/20)
bell(at(19,'midnight')+.05,-7);bell(at(19,'midnight')+.95,-10)
put('applause-0',at(19,'instead')+.25,-17,ln=DUR-at(19,'instead')-.25,fi=.2,fo=.2);put('shorts/laugh',at(19,'igloo'),-17,ln=1.2,fo=.4)
def wh(t,d=.55,db=-21):
  global fx
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;x/=np.abs(x).max();i=max(0,int(t*SR));fx[i:i+n]+=x*10**(db/20)
for t in (at(1,'whole')-.9,E(2)-.15,E(3)-.28,E(4)-.05,E(5)-.2,at(5,'heat')-.1,E(6)-.1,at(6,'springs')-.2,E(7)-.05,at(7,'holds'),at(8,'digs')-.2,at(9,'water')-.3,at(10,'through')-.2,at(11,'draft')-.2,at(12,'whole')-.15,at(13,'neighbors')-.1,E(14)-.15,at(14,'right')-.1,at(15,'where')-.35,E(16)-.2,at(16,"can't")-.25,E(17)-.05,at(17,'broom')-.1,at(17,'up')-.15,E(18)+.02,E(19)-.05,at(19,'midnight')+.3):wh(t)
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
hit(th,-3,1.6);hit(TX['snap'],-7,.9);rise(at(6,'weighs'),TX['snap']-.05,-14);hit(at(11,'door')+.12,-4,1.5);hit(at(15,'snowplow')-.05,-3,1.6);pulse(at(15,'snowplow')+.4,st-.45,-11,.8,.38);rise(at(17,'broom'),st-.12,-11);hit(st,-3,1.4)
if '--plain' in sys.argv:tn[:]=0
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=np.ones(N)
def quiet(a,b,k):env[(tm>a)&(tm<b)]=k      # the march steps back: dark, the plow
quiet(at(11,'door')+.1,at(12,'hangs')-.2,.10);quiet(at(15,'where'),st+.6,.35);quiet(at(19,'freeze'),at(19,'instead')-.1,.4)
mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck);k=.38;tn=tn[:N]*(.7+.3*duck)*1.0;o=v+fx*k*2+mu*1.9+tn
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9+tn)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR);subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
