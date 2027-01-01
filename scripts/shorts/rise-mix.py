# The sound of the film of the house that floats: python3 scripts/shorts/rise-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/rise/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[16][1]+.75;N=int(DUR*SR)
def at(n,w,k=0): return [a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w][k]
def g(f): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',A+f+'.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).copy()
fx=np.zeros(N+SR*4)
def put(x,t,db=0,rate=1,ln=None,fi=.01,fo=.05,ss=0):
  x=x[int(ss*SR):]
  if rate!=1:x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
  if ln:n=int(ln*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]
  x=x.copy();x/=max(1e-6,np.abs(x).max());a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=max(0,int(t*SR));x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
E=lambda n:L[n][0]
def noise(t,d,db,f0,wd=.7,sh=1.5,seed=1):
  n=int(d*SR);x=np.random.RandomState(int(t*10)+seed).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/f0))/wd)**2);put(np.fft.irfft(X,n)*np.hanning(n)**sh,t,db)
def wh(t,d=.5,db=-21):noise(t,d,db,700,1.1)
def tone(t,d,f0,f1,db,w=.3,k=0):
  n=int(d*SR);q=np.arange(n)/SR;f=np.linspace(f0,f1,n);p=2*np.pi*np.cumsum(f)/SR;x=np.sin(p)+w*np.sin(2*p)+w*.5*np.sin(3*p);put(x*np.exp(-q*k)*np.minimum(1,q/.01),t,db,fo=.05)
def creak(t,db=-12,rate=.6,ln=.7):put(g('creak-0'),t,db,rate=rate,ln=ln,fi=.03,fo=.35)
def step(t,n,dt=.3,db=-15,rate=1):
  for i in range(n):put(g('footstep-%d'%(i%5)),t+dt*i,db,rate=rate,ln=.13,fo=.07)
def rn(a,b,db=-20,lp=0):put(g('rain-0'),a,db,ln=b-a,fi=.25,fo=.3)
W_=at
def rocks(t,n,d,db,rate=1.0):
  for i in range(n):put(g('stone-%d'%(i%4)),t+d*(i+.3*((i*7)%3))/n,db-(i%3)*3,rate=rate*(.85+.1*(i%4)),ln=.35,fo=.2)
def strike(t,db=-4):put(g('hammer_nail-%d'%(int(t*7)%8)),t,db,rate=.8,ln=.25,fo=.15)
def cash(t,d=.6):[put(g('pin-0'),t+d*k/7,-18,rate=1.3+.05*k,ln=.05,fo=.03) for k in range(7)];put(g('metal_hit-1'),t+d,-15,rate=1.9,ln=.35,fo=.3)
def drips(a,b,db=-12,q=.5):[put(g('drip-%d'%(k%2)),a+q*k,db,ln=.45,fo=.25) for k in range(int((b-a)/q))]
def crash(t,db=-1):put(g('collapse-0'),t,db,ln=2.0,fo=1.0);put(g('quake-1'),t,db-6,ln=1.2,fo=.7);put(g('wood_crack-2'),t-.12,db-3,rate=.6,ln=.5,fo=.3)
def bd(a,b,f,db,rate=1,fi=.25,fo=.35,**k):put(g(f),a,db,rate=rate,ln=max(.2,b-a),fi=fi,fo=fo,**k)
fire=lambda a,b,db=-13:bd(a,b,'fire-0',db,fi=.15)
blow=lambda a,b,db=-15,rate=1:bd(a,b,'hurricane-0',db,rate)
def frost(t,d=.9,db=-17):   # the crackle of ice growing: a hundred tiny ticks
  R=np.random.RandomState(int(t*100));
  for k in range(int(d*34)):u=t+d*R.rand()**.8;tone(u,.03,2600+3800*R.rand(),2200,db-8*R.rand(),.2,120)
def slam(t,db=-2):put(g('thud-0'),t,db,rate=.95,ln=.45,fo=.3);put(g('door-0'),t-.05,db-5,ln=.4,fo=.2)
def burn(t,n,st,db=-9):
  for i in range(n):put(g('plank-%d'%(i%3)),t+.1+st*i+.58,db-(i%3)*2,rate=.9+.07*(i%5),ln=.22,fo=.14)
  noise(t+.55,1.2,db-3,420,1.2)
def snap(t,db=-3):put(g('wood_crack-%d'%(int(t*10)%3)),t,db,ln=.45,fo=.25)
def alarm(t,n,db=-13):
  for k in range(n):tone(t+.5*k,.3,3150,3150,db,.15)
def clock(a,b,db=-20):[put(g('clocktick-0'),a+.5*k,db,ln=.12,fo=.06) for k in range(int((b-a)/.5))]
def splash(t,db=-5,d=.9):put(g('bucket_pour-0'),t,db,ln=d,fo=.4);noise(t,d,db-4,1400,1.3)
def quack(t,db=-10,rate=1):put(g('shorts/quack'),t,db,rate=rate,fo=.1)
def river(a,b,db=-20):bd(a,b,'water-0',db,fi=.3,fo=.3)
def rush(a,b,db=-10):bd(a,b,'flood-0',db,fi=.3,fo=.35)
def groan(t,db=-10,d=1.2):creak(t,db,.45,d);tone(t,d,62,48,db-5,.5)
# 1: the pool
river(0,E(2),-14);bd(0,E(2),'birds-0',-17);quack(.12,-9);quack(at(1,'swimming')+.3,-13,1.1);splash(.0,-14,.6)
# 2: the river walks in
rn(E(2)-.1,E(5)-.2,-24);rush(E(2),at(2,'walks'),-9);creak(at(2,'walks')+.1,-10,.8,.6);river(at(2,'walks'),at(2,'floats'),-9);rush(at(2,'floats')-.2,E(3),-10);put(g('thud-0'),at(2,'kitchen')+.15,-9,rate=.8,ln=.4,fo=.3)
# 3: sealed
a,z=at(3,'every')-.35,at(3,'submarine')-.1
for k in range(3):q=a+(z-a)*(k*.34+.22);put(g('metal_hit-0'),q,-4,rate=.75+.08*k,ln=.5,fo=.35);put(g('thud-0'),q,-6,rate=1.2,ln=.3,fo=.2);[put(g('drill-0'),q+.1+.1*j,-20,rate=1.4,ln=.09,fo=.03) for j in range(2)]
river(at(3,'living')-.4,E(4),-22);put(g('shorts/meow'),at(3,'dry')+.1,-17)
# 4: the wall
s=at(4,'shoves');rush(E(4),s,-15);groan(at(4,'until'),-9,1.3);groan(at(4,'four')+.2,-7,1.2);snap(s-.35,-7);crash(s+.03,-1);rush(s,E(5)+.3,-4);splash(s+.1,-3,1.3)
# 5: the box
bd(E(5),at(5,'pour')-.1,'wind-0',-20);drips(E(5)+.2,at(5,'pour')-.3,-13,.33);p=at(5,'pour');b=at(5,'build');wh(p-.15,.5,-16);bd(p,b-.3,'concrete-0',-7,fi=.1);put(g('mixer-0'),p,-19,ln=max(.6,b-p),fi=.2,fo=.3);n=max(4,int((E(6)-b)/.17))
for k in range(n):put(g('hammer_nail-%d'%(k%8)),b-.2+.17*k,-11,ln=.15,fo=.08)
put(g('block-0'),b-.25,-8,ln=.3,fo=.2)
# 6: it rises
bd(E(6),at(6,'river')-.3,'birds-0',-18);r=at(6,'river')-.3;rush(r,E(7),-10);tone(r,E(7)-r,110,220,-20,.5);creak(r+.3,-14,.6,1.0);put(g('pin-0'),at(6,'living')+.35,-20,ln=.1,fo=.05)
# 7, 8: adrift
groan(E(7)+.4,-8,1.3);put(g('metal_hit-1'),E(7)+.5,-12,rate=.6,ln=.5,fo=.4);river(E(7),E(9),-12);bd(E(8),E(9),'crickets-0',-20);creak(E(8)+.5,-17,.55,1.0);creak(at(8,'dinner')+.3,-17,.7,.8);put(g('glass-0'),at(8,'dinner')+.1,-20,ln=.3,fo=.2)
# 9: towed, posts, rings
d=at(9,'drive');h=at(9,'hang');put(g('truck-0'),E(9),-12,ln=d-E(9),fi=.15,fo=.25);river(E(9),d,-16)
for o in (-.1,.15):
  for k in range(4):q=d+o+(h-d)*.8*(k+.75)/4;put(g('metal_hit-0'),q,-3-2*(o>0),rate=.55,ln=.5,fo=.35);put(g('thud-0'),q,-4,rate=.7,ln=.35,fo=.25)
tone(h,at(9,'rings')-h,520,230,-22,.4);put(g('metal_hit-1'),at(9,'rings')-.1,-5,rate=.7,ln=.6,fo=.45)
# 10: eighteen feet
rush(E(10),at(10,'but'),-8);tone(E(10),at(10,'but')-E(10)-.2,98,262,-17,.5);q=at(10,'but')+.55;put(g('collapse-0'),q,-8,ln=.7,fo=.5);put(g('wood_crack-0'),q,-4,rate=.7,ln=.4,fo=.3);put(g('metal_hit-0'),q+.03,-6,rate=.45,ln=.9,fo=.7);splash(q,-6)
# 11: the trick
river(E(11),E(12),-17);[tone(E(11)+.3+.12*k,.5,f,f,-20,.2,6) for k,f in enumerate((330,392,494,587,659))];quack(at(11,'duck')-.05,-8);quack(at(11,'duck')+.45,-12,1.15);put(g('shorts/ducklings'),at(11,'whole'),-19,ln=max(.5,E(12)-at(11,'whole')),fo=.3)
# 12: the pipe
r=at(12,'rips');groan(E(12)+.2,-11,1.4);groan(at(12,'pulls'),-7,max(.5,r-at(12,'pulls')));snap(r,0);put(g('metal_hit-0'),r,-4,rate=.8,ln=.5,fo=.4);noise(r,1.0,-8,1800,1.2);f=at(12,'toilet');bd(f+.1,E(13)-.1,'water_pour-0',-5,rate=.8);put(g('boil-0'),f+.3,-10,ln=max(.4,E(13)-f-.3),fo=.2)
# 13: hoses
h=at(13,'hoses');rush(E(13),at(13,'flushes'),-14);[put(g('fabric-%d'%(k%2)),h-.1+.28*k,-10,rate=1.2,ln=.25,fo=.1) for k in range(5)];bd(at(13,'flushes')-.05,E(14)+.05,'water_pour-0',-6,rate=.9)
# 14: down
rush(E(14),at(14,'steer'),-14);tone(at(14,'drops'),1.2,262,131,-21,.5);creak(at(14,'steer'),-12,.9,.7);q=at(14,'spot')+.2;put(g('thud-0'),q,-2,rate=.6,ln=.7,fo=.5);put(g('metal_hit-1'),q,-14,rate=.6,ln=.5,fo=.4)
# 15: mud
bd(E(15),DUR,'birds-0',-21)
for k in range(5):
  q=E(15)-.25+1.05*k
  if q+.5<E(16):
    if q+.1>E(15):put(g('shovel_dig-0'),q+.05,-7,ln=.35,fo=.15)
    put(g('concrete_splat-%d'%(k%2)),q+.98,-8,ln=.35,fo=.2)
# 16: asleep
clock(E(16),at(16,'so')-.2,-21);put(g('shorts/meow'),E(16)+.35,-22,rate=.9);put(g('glass-1'),at(16,'spill')+.05,-21,ln=.25,fo=.15);river(at(16,'so')-.2,DUR,-18);quack(at(16,'so')+.7,-15)
for n in (2,3,5,6,8,9,11,13,15,16):wh(E(n)-.2,.45,-22)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
# music: our own — a low chord that breathes, a slow bell; quiet where nothing moves, gone before the last question
tm=np.arange(N)/SR;mu=np.zeros(N);CH=[(55,82.4,130.8,164.8),(43.7,87.3,130.8,174.6),(49,98,123.5,146.8),(41.2,82.4,123.5,164.8)];B=4.4
for k in range(int(DUR/B)+1):
  a=int(k*B*SR);n=min(N-a,int((B+1.2)*SR))
  if n<=0:break
  q=np.arange(n)/SR;en=np.minimum(1,q/1.1)*np.minimum(1,np.maximum(0,(B+1.2-q))/1.2);c=CH[k%4]
  mu[a:a+n]+=en*sum((np.sin(2*np.pi*f*q)+.6*np.sin(2*np.pi*f*1.004*q+1)+.25*np.sin(2*np.pi*2*f*q))*w for f,w in zip(c,(1,.7,.45,.35)))
  for h,(o,f) in enumerate([(0,c[3]*4),(1.2,c[2]*4),(2.4,c[3]*4),(3.6,c[1]*8)]):
    i=a+int(o*SR);m=min(N-i,int(1.6*SR))
    if m>0:z=np.arange(m)/SR;mu[i:i+m]+=.34*np.exp(-z*3.2)*np.minimum(1,z/.004)*(np.sin(2*np.pi*f*z)+.3*np.sin(2*np.pi*2.01*f*z))
mu/=np.sqrt((mu**2).mean());mu*=.0165
env=(.75+.5*tm/DUR)*(1-.7*((tm>at(4,'four'))&(tm<at(4,'shoves')))-.6*((tm>at(12,'pulls'))&(tm<at(12,'rips')))-.6*(tm>at(16,'so')-.1));mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
