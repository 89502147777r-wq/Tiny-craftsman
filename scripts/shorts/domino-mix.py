# The sound of the film of the dominoes: python3 scripts/shorts/domino-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/domino/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[18][1]+.5;N=int(DUR*SR)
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
J=json.load(open(H+'src/shorts/domino/hits.json'))
# a domino struck: the small ones tick, the big ones boom and shake the ground
def hit(n,t,db=0):
  r=max(.38,2.1*.87**(n-1));put(g('tile-%d'%(n%6)),t,-13+n*.35+db,rate=r*1.05,ln=.12+.02*n,fo=.09);put(g('stone-%d'%(n%4)),t,-15+n*.7+db,rate=r,ln=.10+.03*n,fo=.09)
  if n>6:put(g('block-%d'%(n%5)),t,-12+(n-6)*.9+db,rate=max(.4,1.1-.09*(n-6)),ln=.3+.06*(n-6),fo=.25);put(g('thud-0'),t,-13+(n-6)*1.5+db,rate=max(.35,1-.09*(n-6)),ln=.5+.08*(n-6),fo=.4)
  if n>9:tone(t,.7,58,38,-13+(n-9)*2+db,.3,4);put(g('quake-0'),t,-20+(n-9)*2+db,ln=.9,fo=.7)
bits=lambda t,db=-13:[put(g('stone-%d'%(i%4)),t+.09*i+.05*(i%2),db-i*.8,rate=1.5+.1*i,ln=.09,fo=.06) for i in range(5)]
# the yard, the toy
put(g('birds-0'),0,-25,ln=E(5),fi=.02,fo=.8);put(g('tile-0'),0,-4,rate=1.7,ln=.14,fo=.1);creak(.05,-9,.36,1.5);put(g('tile-2'),at(1,'toy')+.05,-7,rate=1.9,ln=.12,fo=.09);wh(at(1,'chimney'),.4,-20)
for k,w in enumerate(('leans','house','week')):t=at(2,w)+.1;creak(t-.05,-8+k,.38-.03*k,1.0);bits(t+.55,-13)
put(g('paper-0'),at(2,'forty')-.35,-10,ln=.5,fo=.3);put(g('cash-0'),at(2,'thousand'),-12,ln=.7,fo=.4)
put(g('tile-3'),at(1,'knock'),-13,rate=1.5,ln=.12,fo=.08);put(g('tile-4'),at(3,'knock'),-11,rate=1.3,ln=.12,fo=.08)
# the plan in the air: thirteen notes going down
t0=at(3,'every')+.1;d=(at(3,'thirteen')-.05-t0)/12
for i in range(1,13):tone(t0+i*d,.35,880*.88**i,860*.88**i,-19+i*.4,.25,7)
put(g('turf-0'),J['A'][0][0]*0+J['A'][0][1]-.12,-18,rate=1.4,ln=.12)
for n,t in J['A']:hit(n,t,1)
f=at(4,'fifth');hit(4,f-.05,2);noise(at(4,'slides')-.1,.8,-9,1500,.9);put(g('rake-0'),at(4,'slides')-.1,-13,rate=1.2,ln=.6,fo=.3)
# the concrete
p=at(5,'pours')-.1;q=E(6)-1.6;put(g('mixer-0'),E(5)-.2,-17,ln=q-E(5)+.4,fi=.2,fo=.5);put(g('concrete-0'),p,-10,ln=q-p,fi=.15,fo=.4);put(g('concrete_splat-0'),p,-9,ln=.6,fo=.3);put(g('thud-0'),at(5,'got'),-9,rate=1.3,ln=.3,fo=.2);put(g('stone-1'),at(5,'grip')-.05,-9,rate=.6,ln=.25,fo=.15)
for t in (at(5,'now')-.5,at(7,'crane')-.5):put(g('clocktick-0'),t,-13,rate=2,ln=.45,fo=.1);wh(t,.5,-14)
# number ten
hit(10,E(6)+.12,-6);y=at(6,'weighs')
for i in range(3):put(g('creak-1'),y+.1+.55*i,-15,rate=.7,ln=.4,fo=.25)
for i in range(3):put(g('rake_loop-0'),y+.2+.5*i,-19,rate=1.3,ln=.22,fo=.1)
put(g('thud-0'),L[6][1]+.02,-9,rate=.7,ln=.5,fo=.4)
# the beds and the crane
c=at(7,'crane');put(g('mixer-0'),E(7)-.1,-19,ln=c-E(7),fi=.2,fo=.4);put(g('concrete-0'),E(7),-12,ln=c-E(7)-.2,fi=.1,fo=.3);put(g('truck-1'),c-.6,-20,ln=E(10)-c,fi=.4,fo=.8);tone(c-.1,E(8)-c-.1,84,118,-17,.6);creak(c,-9,.5,.9);put(g('metal_hit-0'),c-.1,-9,rate=1.1,ln=.4,fo=.3);creak(c+.9,-11,.42,.9)
# the wrong house
v0=at(8,'falls')-.2;noise(v0,at(8,'hits')-v0+.1,-9,340,.9,.6);put(g('thud-0'),at(8,'hits')+.05,-2,rate=.6,ln=.7,fo=.5);tone(at(8,'hits')+.05,.8,90,55,-10,.4,3)
# turned one by one
for i in range(11):put(g('stone-%d'%(i%4)),J['turn'][i]+.04,-17+i*.6,rate=max(.45,1.5-.1*i),ln=.2,fo=.12);put(g('tile-%d'%(i%6)),J['turn'][i]+.40,-15+i*.7,rate=max(.45,1.7-.12*i),ln=.16,fo=.12)
tone(E(9),1.9,110,86,-18,.6);hit(11,at(9,'turns')+.95,-6)
# the cat
put(g('shorts/meow'),at(10,'cat')-.05,-11,ln=.8,fo=.3);put(g('footstep-2'),at(10,"jumps")+.44,-15,rate=1.6,ln=.1,fo=.07);wh(at(10,'jumps'),.4,-19)
for n,t in J['B']:hit(n,t)
hit(12,J['Bend'],2);put(g('debris-0'),J['Bend']+.05,-9,ln=.9,fo=.6);put(g('shorts/meow'),J['B'][5][1],-13,rate=1.25,ln=.5,fo=.2)
# one out, set aside
o=at(12,'leaves')+.15;put(g('stone-0'),o,-10,rate=.7,ln=.3,fo=.2);step(o+.3,4,.26,-16);put(g('block-2'),at(12,'just')+.15,-7,rate=.9,ln=.3,fo=.2)
z=at(13,'taller')+.35;tone(E(13)-.2,z-E(13)+.2,118,84,-17,.6);hit(13,z,-7);put(g('gate_latch-0'),at(13,'whole'),-13,ln=.3,fo=.2);step(at(13,'street'),5,.24,-18)
# the good run, and the silence
for n,t in J['C']:hit(n,t,3)
hit(6,E(15)-.1,2);st=at(15,'stops')+.02;put(g('crickets-0'),st+.1,-17,ln=E(16)-st-.1,fi=.1,fo=.2);put(g('drip-0'),st+.3,-15,rate=.6,ln=.5,fo=.35)
step(at(16,'runs')-.15,4,.17,-12,1.1);put(g('stone-0'),at(16,'runs')+.35,-10,rate=.7,ln=.3,fo=.2);put(g('block-1'),at(16,'stands')+.27,-6,rate=.9,ln=.3,fo=.2)
for n,t in J['D']:hit(n,t,2)
step(J['D'][0][1]+.45,13,.155,-12,1.1)
# the blow, the fall, the ground
h=J['hits'];G=J['ground'];hit(13,J['land'],3);hit(13,h,5);put(g('collapse-0'),h,-8,ln=1.2,fo=.7);creak(h+.15,-6,.3,1.6);bits(h+.2,-9);creak(h+1.3,-7,.26,1.5);noise(G-1.7,1.8,-5,260,.9,.5);put(g('explosion-0'),G-.02,-5,rate=.8,ln=1.6,fo=1.2);put(g('collapse-1'),G-.03,-2,ln=2.2,fo=1.4);put(g('quake-1'),G-.05,-7,ln=1.8,fo=1.2);tone(G,1.4,52,30,-3,.3,2);put(g('debris-1'),G+.3,-9,ln=1.6,fo=1.0);put(g('debris-2'),G+.8,-14,ln=1.6,fo=1.0)
put(g('paper-0'),at(18,'forty')-.4,-9,ln=.5,fo=.3);put(g('cash-0'),at(18,'thousand'),-11,ln=.7,fo=.4);put(g('birds-0'),at(18,'crew'),-23,ln=DUR-at(18,'crew'),fi=.8,fo=.1);put(g('tile-0'),at(18,'domino')+.02,-6,rate=1.7,ln=.14,fo=.1)
for t in [E(n)-.2 for n in (3,5,7,9,12,13,18)]:wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=1-.95*((tm>st-.05)&(tm<E(16)-.1))-.5*((tm>h)&(tm<G+.6));mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
