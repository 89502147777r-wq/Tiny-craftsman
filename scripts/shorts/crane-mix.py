# The sound of the film of the crane: python3 scripts/shorts/crane-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/crane/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[17][1]+.5;N=int(DUR*SR)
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
RISE=E(3)+1.0;tp=E(10)+.30;tc=at(10,'clears')+.28;tg=at(12,'arms')+.02;tpop=at(15,'clip')+.10;tland=tpop+.75
# the lift: the winch, the block, the air; the street stays below
tone(0,RISE,92,128,-19,.6);put(g('hydraulic-0'),0,-20,ln=RISE,fi=.02,fo=.4);put(g('metal_hit-0'),0,-9,rate=1.2,ln=.4,fo=.3);creak(.25,-10,.8,.6);put(g('truck-1'),0,-24,ln=6,fo=4);wh(at(1,'twirled'),.45,-17);wh(at(1,'twirled')+.5,.45,-17);wh(at(2,'crane'),.4,-19)
put(g('fabric-0'),at(2,'twisted')-.1,-13,ln=.5,fo=.3);noise(E(3)-.2,1.6,-15,500,1.1);put(g('metal_hit-1'),RISE,-10,rate=.8,ln=.5,fo=.4);creak(RISE+.05,-11,.55,.9)
put(g('shorts/horn-car'),at(3,'high')+.1,-27,rate=.9,ln=.5,fo=.3)
# lunch: his steps on the grating, a bite
for i in range(4):put(g('metal_hit-%d'%(i%2)),at(3,'just')+.42*i,-24,rate=1.7,ln=.1,fo=.07)
put(g('paper-0'),at(3,'lunch')-.1,-16,ln=.5,fo=.3)
# the radio: a click, his voice as a squawk of the speaker in the cab
put(g('pin-0'),at(4,'radio'),-9,rate=1.6,ln=.08);noise(at(4,'radio')+.1,.3,-16,2600,.7);y=at(4,'comes');wh(y-.35,.6,-15);put(g('pin-0'),y+.1,-10,rate=1.2,ln=.08);
sc=g('shorts/scream');put(sc,at(4,'yells')-.05,-11,rate=.8,ln=.55,fo=.2,ss=.4);X=np.fft.rfft(sc);f=np.fft.rfftfreq(len(sc),1/SR);r=np.tanh(np.fft.irfft(X*((f>600)&(f<2800)),len(sc))*30);put(r,at(4,'out'),-10,rate=.8,ln=.9,fo=.3)
noise(y+.15,1.5,-19,2400,.6,.5);put(g('wind-0'),y,-26,ln=E(6)-y,fi=.3,fo=.4)
# the brake
bk=at(5,'brake')-.05;creak(at(5,'leaves')+.4,-16,.9,.6);put(g('gate_latch-0'),bk-.03,-4,rate=.75,ln=.35,fo=.25);put(g('thud-0'),bk,-7,rate=.6,ln=.5,fo=.4);creak(at(5,'turn')-.1,-9,.42,1.5)
# the wind; it takes a breath
put(g('hurricane-0'),E(6)-.15,-11,ln=at(14,'breath')-E(6)+.3,fi=.5,fo=.35);put(g('wind-0'),at(15,'flies')-.1,-15,ln=DUR-at(15,'flies'),fi=.4,fo=.1);noise(at(6,'picks')-.3,1.2,-8,420,1.1);put(g('fabric-1'),at(6,'picks'),-15,ln=.8,fo=.4)
# the balcony
put(g('watering-0'),at(7,'past'),-15,ln=at(8,'back')-at(7,'past'),fi=.4,fo=.5);put(g('birds-0'),at(7,'past'),-22,ln=2.5,fi=.3,fo=.6)
for i in range(4):wh(at(8,'starts')+.36*i,.42,-14+i*.4)
creak(at(9,'stops')-.2,-12,.7,.6);put(g('thud-0'),at(9,'tank'),-10,rate=.5,ln=.7,fo=.6);creak(at(9,'straight'),-13,.4,.9)
# the swing: air at the middle of each, the strap at the ends; over the tank
P1=(tc-tp)/max(1,round((tc-tp)/2.6));P2=(tg-tc)/3
for t0,P,n in ((tp,P1,round((tc-tp)/P1)),(tc,P2,3)):
  for i in range(int(n)):
    for h in (.25,.75):noise(t0+P*(i+h)-.4,.8,-13 if t0==tp else -11,480,1.0)
    creak(t0+P*(i+1)-.15,-15,.75,.4)
put(g('plank-0'),tc-.02,-13,rate=1.5,ln=.15,fo=.1);noise(tc-.25,.5,-10,1500,.9)
# the column
put(g('thud-0'),tg,-1,rate=.9,ln=.45,fo=.35);put(g('block-1'),tg+.01,-8,ln=.25,fo=.15);put(g('fabric-0'),tg+.05,-11,ln=.4,fo=.25)
put(g('metal_hit-0'),at(13,'clipped'),-8,rate=1.6,ln=.3,fo=.25);tone(at(13,'elephants')-.05,1.0,62,48,-9,.8,1.2);creak(at(13,'leaving')-.4,-8,.4,1.6)
tt=at(14,'tight');put(g('cord-0'),tt-.05,-6,rate=.6,ln=.5,fo=.4);tone(tt,at(14,'breath')-tt-.35,70,150,-15,.9);creak(tt+.3,-9,.5,1.2);creak(tt+1.6,-10,.6,1.2)
for i in range(7):put(g('stone-%d'%(i%4)),at(14,'slip')-.1+.11*i,-14,rate=2.0,ln=.07,fo=.05)
# loose, the clip, the hook away, the jump
put(g('fabric-1'),at(15,'loose')-.1,-9,ln=.5,fo=.3);put(g('gate_latch-1'),tpop,-1,rate=1.5,ln=.25,fo=.15);put(g('metal_hit-1'),tpop+.02,-8,rate=1.8,ln=.4,fo=.35);wh(tpop+.1,.9,-7);put(g('thud-0'),tland,-4,rate=1.1,ln=.35,fo=.25);put(g('footstep-0'),tland,-8,ln=.15,fo=.08)
step(E(16)+.55,8,.27,-13);n0=at(16,'eighteen');put(g('drip-0'),n0-.1,-13,rate=.5,ln=.6,fo=.4)
# the operator is back
put(g('door-0'),E(17)+.1,-13,ln=.6,fo=.3);put(g('gate_latch-0'),at(17,'happy')+.1,-9,rate=.9,ln=.3,fo=.2);s0=at(17,'sending');tone(s0-.2,DUR-s0+.2,92,120,-17,.6);creak(s0,-10,.6,1.0);put(g('metal_hit-0'),DUR-.35,-6,rate=1.2,ln=.35,fo=.2)
hit=tpop;br=at(14,'breath')
for t in [E(n)-.2 for n in (4,7,9,11,13,17)]:wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=1-.93*((tm>at(14,'second')-.1)&(tm<tpop));mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
