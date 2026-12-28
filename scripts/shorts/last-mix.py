# The sound of the film of the last house: python3 scripts/shorts/last-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/last/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[16][1]+.55;N=int(DUR*SR)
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
def fall(t,db=-8,rate=1):put(g('thud-0'),t,db,rate=.8*rate,ln=.3,fo=.2)
dig(.12,-5);dig(.62,-7,1.1);earth(.25,-11,.5);put(g('excavator-0'),0,-14,ln=at(4,'two')+.2,fi=.02,fo=.7)
for i in range(3):put(g('hydraulic-0'),1.9+3.2*i,-19,rate=1+.1*i,ln=.8,fi=.1,fo=.3)
put(g('birds-0'),E(2),-24,ln=8,fi=.4,fo=.6);wh(at(1,'smiles')-.2,.5,-18)
fd=at(4,'four');put(g('mallet-0'),fd-.05,-9);dig(at(4,'stops')-.1,-7,.9);put(g('mallet-1'),at(4,'two')-.05,-6,rate=.8)
h=at(5,'half');put(g('rebar-0'),h+.25,-7,ln=.8,fo=.4);step(h+.4,5,.18,-13);put(g('rebar-1'),at(5,'stays')+.05,-6,ln=.8,fo=.4);tr=at(5,'truck');put(g('truck-0'),tr-.6,-11,ln=E(6)-tr+1.1,fi=.3,fo=.6);put(g('backup-0'),tr-.2,-16,ln=.8,fo=.1);c=at(5,'concrete');put(g('concrete-0'),c,-5,ln=1.6,fi=.1,fo=.5);put(g('mixer-0'),c-.2,-15,ln=1.8,fi=.2,fo=.4)
n=E(6)-.15
while n<at(6,'waterproofing')+.3:block(n,-10+(int(n*9)%3));n+=.21
put(g('fabric-0'),at(6,'waterproofing'),-12,rate=.6,ln=.5,fo=.2);put(g('paper-0'),at(6,'leaves')-.05,-7,ln=.6,fo=.3);fall(at(6,'box')-.05,-9);step(at(6,'drain')-.1,6,.18,-14);earth(E(7)-.1,-9,1.0);put(g('concrete-0'),E(7)+.15,-13,ln=1.0,fi=.2,fo=.4)
step(at(7,'boss')-.2,4,.25,-12,.85);put(g('birds-1'),at(7,'looks'),-20,ln=2.4,fi=.2,fo=.5)
n=E(8)-.2;i=0
while n<at(8,'nobody')+.35:block(n,-8+(i%3),.85+.05*(i%5));i+=1;n+=.105
put(g('trowel-0') if os.path.exists(A+'trowel-0.mp3') else g('screed-0'),at(8,'walls'),-14,ln=.5,fo=.2);n=at(8,'nobody')+.1
while n<at(8,'straight')+.4:put(g('plank-%d'%(i%3)),n,-9+(i%2)*2,rate=.9,ln=.25,fo=.12);i+=1;n+=.12
n=at(8,'straight')+.05
while n<E(9)+.25:nail(n,-11);n+=.10
put(g('creak-0'),at(8,'straight')+.1,-12,rate=.6,ln=.5,fo=.2)
for i,w in enumerate(('shingle','two')):t=at(9,w)+(.05 if i==0 else -.22);nail(t,-3,.85);nail(t+.21,-3,.8)
put(g('snap-0'),at(9,'two')+.25,-10,ln=.15,fo=.08);put(g('snap-0'),at(9,'two')+.33,-10,rate=1.1,ln=.15,fo=.08);n=at(9,'four');i=0
while n<at(9,'uses'):nail(n,-17,1.2);n+=.11
n=E(10)+.1
while n<at(10,'windows')-.1:put(g('brick-%d'%(i%8)),n,-9+(i%3),ln=.22,fo=.12);i+=1;n+=.095
for k in range(6):put(g('glass-%d'%(k%4)),at(10,'windows')-.25+.09*k,-14,rate=.8,ln=.2,fo=.12)
put(g('door-0'),at(10,'windows')+.35,-10,ln=.5,fo=.2)
for k in range(3):put(g('switch-0') if os.path.exists(A+'switch-0.mp3') else g('snap-0'),at(10,'lights')+.09*k,-9,ln=.1,fo=.05)
put(g('plant_dig-0'),at(10,'lights')+.3,-13,ln=.5,fo=.2);put(g('plant_dig-1'),at(10,'know')-.2,-13,ln=.5,fo=.2)
put(g('birds-1'),E(11)-.2,-17,ln=3.4,fi=.3,fo=.6);put(g('crickets-0'),E(12),-20,ln=E(15)-E(12),fi=.6,fo=.6);step(E(12)+.1,7,.27,-12,.85);step(at(12,'still'),5,.27,-12,.85)
k=at(13,'keys');put(g('gate_latch-0'),at(13,'drops')-.05,-9,rate=1.6,ln=.3,fo=.15);put(g('gate_latch-1'),at(13,'hand')-.06,-5,rate=1.5,ln=.35,fo=.2);put(g('pin-0'),at(13,'hand')-.05,-9,rate=1.1)
put(g('thud-0'),at(13,'yours'),-9,rate=.42,ln=.9,fo=.7);put(g('crickets-0'),E(15)-.3,-12,ln=1.6,fi=.3,fo=.6)
rn=at(15,'rain');put(g('rain-0'),rn-.35,-7,ln=DUR-rn+.35,fi=.5,fo=.05);put(g('thunder-0'),rn-.05,-5,ln=2.8,fo=1.2);step(E(16)-.5,6,.17,-10);put(g('switch-0') if os.path.exists(A+'switch-0.mp3') else g('snap-0'),at(16,'which')+.2,-8,ln=.12,fo=.06)
cw=at(16,'wall');put(g('wood_crack-0'),cw,-6,rate=.6,ln=.6,fo=.3);put(g('stone-1'),cw+.3,-8,rate=.7,ln=.4,fo=.2);put(g('drip-0'),at(16,'first')-.05,-8);put(g('drip-1'),at(16,'first')+.3,-8)
hit=at(13,'yours');sg=rn;st=-9

for t in [E(n)-.2 for n in range(2,17)]:wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=1-.6*((tm>st-.8)&(tm<st+.4))-.8*((tm>hit-.1)&(tm<hit+.9))-.5*((tm>sg-1)&(tm<sg+.5));mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
