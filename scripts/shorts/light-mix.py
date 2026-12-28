# The sound of the film of the light: python3 scripts/shorts/light-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/light/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[17][1]+.5;N=int(DUR*SR)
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
def click(t,db=-6):put(g('pin-0'),t,db,rate=1.4,ln=.12,fo=.08);put(g('gate_latch-1'),t,db-4,rate=1.5,ln=.16,fo=.1)
def wave(t):  # the wave of light: a low rise, air, a chime of three glasses
  noise(t-.05,1.1,-7,320,1.2,.8);put(g('thud-0'),t,-7,rate=.45,ln=.9,fo=.7)
  n=int(1.5*SR);q=np.arange(n)/SR;x=sum(np.sin(2*np.pi*f*q)*np.exp(-q*k)*a for f,k,a in ((523,3,.5),(784,3.4,.4),(1175,4,.3),(1568,5,.2)));put(x*np.minimum(1,q/.02),t+.05,-17)
def snuff(t,db=-9):put(g('boil-0'),t,db,rate=1.5,ln=.35,fo=.3);noise(t,.4,db-4,2500,.8)
def step(t,n,dt=.26,db=-17,rate=1):
  for i in range(n):put(g('footstep-%d'%(i%5)),t+dt*i,db,rate=rate,ln=.13,fo=.07)
OUT=[at(1,'goes')+.12,E(4)+.02,at(6,'valve')+.34,L[7][1]-.02,L[9][1]-.05,at(11,'wind')+.12,L[13][1]-.05];ON=[at(1,'out')+.42,E(4)+.42,at(6,'valve')+.78,L[7][1]+.16,L[9][1]+.13,E(12)+.10,at(16,'light')-.10]
for t in ON:wave(t)
# 2026, 1925
click(OUT[0]-.02,-3);put(g('truck-1'),0,-30,ln=ON[0],fo=.2);put(g('clocktick-0'),E(3)+.1,-13,ln=OUT[1]-E(3)-.1,fo=.05);put(g('truck-0'),ON[0]+.5,-27,rate=1.3,ln=3,fi=.6,fo=.8)
put(g('glass_break-0'),OUT[1],-19,rate=1.7,ln=.25,fo=.2);put(g('snap-0'),OUT[1],-3,ln=.15,fo=.08);put(g('thud-0'),OUT[1],-5,rate=.7,ln=.4,fo=.3)
# 1880: the gas hisses, the horse goes by, he blows, the tap
step(ON[1]+.25,4,.25,-14);put(g('torch-0'),ON[1]+.1,-17,ln=OUT[2]-ON[1]-.1,fi=.3,fo=.25)
for i in range(16):put(g('stone-%d'%(i%4)),ON[1]+.8+.31*i+(.1 if i%2 else 0),-25,rate=1.6,ln=.1,fo=.07)
noise(at(5,'blows')-.05,.8,-8,900,1.0,.7);put(g('torch-0'),at(5,'gas'),-11,rate=.7,ln=at(6,'valve')-at(5,'gas'),fi=.3,fo=.3);put(g('creak-1'),at(6,'valve')-.05,-10,rate=1.5,ln=.4,fo=.15);snuff(OUT[2]-.05,-14)
# 1820: the sea, the whale
put(g('waves-0') if os.path.exists(A+'waves-0.mp3') else g('flood-0'),ON[2]+.1,-17,ln=OUT[3]-ON[2]+.2,fi=.4,fo=.4);step(ON[2]-.05,4,.2,-14,.9);wl=at(6,'whale')
n=int(1.7*SR);q=np.arange(n)/SR;f=np.interp(q,[0,.5,1.0,1.7],[95,190,150,75]);x=np.sin(2*np.pi*np.cumsum(f)/SR)+.5*np.sin(4*np.pi*np.cumsum(f)/SR)+.25*np.sin(6*np.pi*np.cumsum(f)/SR);put(x*np.hanning(n)**.7,wl-.25,-10)
put(g('flood-0'),wl-.35,-10,ln=1,fi=.05,fo=.7);put(g('flood-0'),wl+1.1,-5,rate=.8,ln=1.2,fi=.02,fo=.9);put(g('creak-0'),at(7,'ships') if 1 else 0,-17,rate=.5,ln=.9,fo=.4);put(g('drip-0'),at(7,'last'),-6);put(g('drip-1'),at(7,'drop'),-4,rate=.8);snuff(OUT[3],-11)
# 1350: fat spits, the mouse
put(g('fire-0'),ON[3]+.1,-20,rate=1.4,ln=OUT[4]-ON[3],fi=.3,fo=.1);put(g('drip-0'),at(8,'smokes'),-15,rate=.7)
mr=at(9,'something');put(g('shorts/mouse'),mr,-12,ln=.8,fo=.2)
for i in range(9):put(g('footstep-%d'%(i%5)),mr+.07*i,-17,rate=2.6,ln=.05,fo=.03)
for i in range(11):put(g('plaster-0') if i%2 else g('rake-0'),at(9,'dark')+.15+.075*i,-14,rate=1.9,ln=.06,fo=.03)
snuff(OUT[4],-8)
# Rome: the oil, the plate, the gust
put(g('crickets-0'),ON[4]+.1,-24,ln=OUT[5]-ON[4],fi=.4,fo=.3);put(g('water_pour-0'),at(10,'runs')+.22,-12,rate=1.3,ln=at(10,'night')-at(10,'runs')-.35,fi=.05,fo=.15);put(g('pot-1'),at(10,'night')+.3,-12,ln=.3,fo=.2);put(g('pot-0'),at(11,'eat'),-10,rate=1.2,ln=.35,fo=.2)
put(g('hurricane-0'),at(11,'gust')-.15,-5,ln=E(12)-at(11,'gust')+.5,fi=.15,fo=.5);snuff(OUT[5],-7)
# the fire
put(g('fire-0'),ON[5],-10,ln=OUT[6]-ON[5],fi=.3,fo=.8);put(g('crickets-0'),ON[5]+.3,-19,ln=OUT[6]-ON[5]-.4,fi=.5,fo=.1)
nh=at(12,'thousand')+.1;n=int(1.3*SR);q=np.arange(n)/SR;f=np.interp(q,[0,.25,.9,1.3],[170,390,330,200]);x=sum(np.sin(2*np.pi*k*np.cumsum(f)/SR)/k for k in range(1,8));put(x*np.hanning(n)**.5,nh,-21)
snuff(OUT[6]-.05,-8)
# the dark: breath; the stones
def breath(t,d,db,f=420):noise(t,d,db,f,.9,.8,5)
for i in range(5):t=E(14)+.55+1.35*i;(breath(t,.62,-6,520),breath(t+.62,.7,-7,330)) if t<E(16)-.6 else 0
put(g('quake-1'),E(14),-13,ln=E(15)-E(14),fi=.4,fo=.4);hits=[at(15,'together')-.02,at(15,'nothing')+.05,at(15,'again')+.12,at(15,'spark')-.05]
for i,t in enumerate(hits):put(g('stone-%d'%i),t,-1,rate=1.25,ln=.25,fo=.15);put(g('chisel-%d'%i),t,-7,rate=1.3,ln=.12,fo=.08)
n=int((ON[6]-hits[3])*SR);q=np.arange(n)/SR;put(np.sin(2*np.pi*np.cumsum(np.linspace(500,1700,n))/SR)*np.linspace(.2,1,n),hits[3]+.05,-24,fo=.03)
# home: the light, the cat, the hand on the chain
click(ON[6],-6);put(g('shorts/meow'),at(16,'cat')+.45,-9,ln=1.0,fo=.3);c=at(16,'cat');n=int(1.6*SR);q=np.arange(n)/SR;pr=np.random.RandomState(4).randn(n);X=np.fft.rfft(pr);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/180))/.9)**2);put(np.fft.irfft(X,n)*(.35+.65*(np.sin(2*np.pi*25*q)>0))*np.hanning(n)**.4,c-.3,-10);put(g('truck-1'),E(17),-30,ln=DUR-E(17),fi=.3,fo=.05);put(g('pin-0'),at(17,'off')+.15,-12,rate=1.4,ln=.1,fo=.06)
hit=OUT[6];st=OUT[1]
for t in [E(n)-.2 for n in (3,5,7,9,11,13,15,17)]:wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=1-.6*((tm>st-.3)&(tm<st+.4))-.94*((tm>hit-.1)&(tm<ON[6]));mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
