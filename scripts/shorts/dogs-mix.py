# The sound of the film of the dog mansion: python3 scripts/shorts/dogs-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/dogs/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[13][1]+.75;N=int(DUR*SR)
def at(n,w,k=0):
  import re
  x=[a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w];return x[k]
def rd(f):
  b=subprocess.run(['ffmpeg','-v','error','-i',A+f+'.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout;return np.frombuffer(b,np.float32).copy()
fx=np.zeros(N+SR*4)
def put(x,t,db=0,rate=1,ln=None,fi=.01,fo=.05,ss=0,peak=True):
  x=x[int(ss*SR):]
  if rate!=1:x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
  if ln:
    n=int(ln*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]
  x=x.copy();
  if peak:x/=max(1e-6,np.abs(x).max())
  a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=max(0,int(t*SR));x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
g=rd;r=np.random.RandomState(3)
E=lambda n:L[n][0]
def bark(t,db=-10,rate=1,k='bark'):put(g('shorts/'+k),t,db,rate=rate,fi=.002)
def shiv(a,b,db=-17):   # teeth: dry little clicks, 11 a second
  q=np.random.RandomState(5);n=int(.018*SR);c=q.randn(n)*np.exp(-np.arange(n)/SR/.0022);t=a
  while t<b:put(c,t,db+q.uniform(-4,0),fi=.0003,fo=.004);t+=1/11+q.uniform(-.012,.012)
def whis(t,db=-9):   # a whistle by the fingers: up, then a long fall
  for d,f0,f1,o in((.16,1500,2500,0),(.42,2650,1650,.19)):
    m=int(d*SR);tt=np.linspace(0,1,m);f=f0+(f1-f0)*tt**1.3;ph=2*np.pi*np.cumsum(f)/SR;put((np.sin(ph)+.12*np.sin(2*ph)+.05*np.random.RandomState(1).randn(m))*np.minimum(1,np.minimum(tt,1-tt)*9),t+o,db)
def drop(t,db,f=1500):
  m=int(.06*SR);tt=np.arange(m)/SR;put(np.sin(2*np.pi*np.cumsum(f*(1+5*tt))/SR)*np.exp(-tt/.014),t,db,fi=.001)
CH=at(1,'and')   # the cut from the bedroom to the mansion in the snow
put(g('fabric-1'),.0,-7,rate=.9,ln=.45,fi=.002,fo=.2);put(g('thud-0'),.58,-4,rate=.8,fi=.002);put(g('creak-0'),.62,-14,ln=.4,fo=.2)   # thrown out of the bed, and down on the floor
bark(.03,-10,1.05);bark(.30,-13,.9,'bark2');bark(1.2,-15,1.15)
put(g('wind-0'),CH-.05,-18,ln=E(3)-CH+1,fi=.05,fo=.5);shiv(CH+.05,E(2)-.1,-12);bc=at(2,'freezing');shiv(at(2,'and')+.1,E(3)-.1,-14);put(g('shorts/whine'),bc-.1,-15,ln=1.2,fo=.3)
whis(E(4)+.12)
q=np.random.RandomState(8)
for i in range(5):bark(at(4,'so')+.35+.27*i,-14-(i%2)*3,[1,.85,1.15,.95,1.3][i],['bark','bark2'][i==3])
put(g('footstep-2'),at(4,'invites'),-20,rate=2,ln=1.4)
d0=at(5,'ceiling');
for i in range(9):drop(d0+.12*i,-18-q.uniform(0,5),q.uniform(1100,2300))
r0=at(5,'raining')-.35;put(g('rain-0'),at(5,'water')-.1,-17,ln=E(6)-at(5,'water'),fi=.3,fo=.15)
for i in range(16):drop(r0+.1*i,-15-q.uniform(0,6),q.uniform(900,2300))
for i in range(3):put(g('fabric-1'),r0+.35+.45*i,-15,rate=2.6,ln=.4,fo=.15)
put(g('shorts/whine'),r0+.5,-20,rate=1.2,ln=1,fo=.3)
h=at(6,'hole');put(g('hacksaw-0'),E(6)-.05,-9,ln=h-E(6)+.03,fi=.02,fo=.04);put(g('wood_crack-0'),h-.02,-9);put(g('thud-0'),h+.62,-11,rate=.8);put(g('sand_pour-0'),h+.65,-20,ln=.5,fo=.3)
wz=at(7,'heat');put(g('wind-0'),E(7),-15,ln=E(8)-E(7),fi=.8,fo=.4);shiv(at(7,'snow'),at(7,'by')-.1,-18)
for i in range(5):
  for j in range(6):put(g('footstep-%d'%(j%5)),at(7,'by')+.42*i+.17*j,-24,rate=1.7,ln=.12,fo=.06)
bark(at(7,'gone')+.1,-24,.8)
for i,t in enumerate((E(8)-.1+.42,at(8,'finally')+.47,at(8,'small')+.47,at(8,'tiny')+.97)):put(g('plank-%d'%(i%3)),t-.06,-10);put(g('hammer_nail-%d'%i),t+.12,-13);put(g('hammer_nail-%d'%(i+3)),t+.3,-13)
for i in range(2):put(g('snap-0'),at(8,'tiny')+.05+.14*i,-13,rate=1.6,ln=.09,fo=.05)
put(g('fabric-1'),at(8,'turn')-.5,-19,rate=1.2,ln=.8,fo=.3)
bark(E(9)+.7,-13);bark(E(9)+1.0,-14,1.05)
st=at(9,'storm');put(g('hurricane-0'),at(9,'until')-.2,-14,ln=E(11)-at(9,'until'),fi=.4,fo=.4);put(g('thunder-0'),st-.05,-7,ln=2,fo=1);put(g('snap-0'),at(9,'power'),-9,rate=.6);put(g('hurricane-0'),E(11)-.1,-24,ln=E(12)-E(11),fi=.2,fo=.6);shiv(at(9,'now'),E(10)-.2,-15)
for j in range(9):put(g('footstep-%d'%(j%5)),E(10)-.05+.13*j,-15,rate=1.2,ln=.16,fo=.08)
put(g('thud-0'),at(10,'but')+.12,-9,rate=1.3);bark(at(10,'but')+.45,-20,1.2);shiv(at(10,'for'),E(11)-.1,-16)
whis(E(11)+.12)
for i in range(6):
  t=at(11,'jump')-.35+.25*i;put(g('fabric-1'),t+.53,-12,rate=.8+.06*i,ln=.35,fo=.2);put(g('thud-0'),t+.55,-16,rate=1.3);
  if i%2:bark(t,-16,[1,.85,1.15,.95,1.3,1.1][i])
put(g('creak-0'),at(11,'bed')+.2,-17,ln=.6,fo=.3)
def snore(t,db=-15):
  n=int(.75*SR);tt=np.arange(n)/SR;x=np.random.RandomState(4).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((f-260)/170)**2)+.4*np.exp(-((f-900)/250)**2);put(np.fft.irfft(X,n)*(.35+.65*np.maximum(0,np.sin(2*np.pi*27*tt)))*np.hanning(n),t,db)
snore(at(11,'best')+.1,-18);snore(at(11,'life')-.3,-18)
put(g('birds-0'),E(12)-.05,-24,ln=2.5,fi=.2,fo=.6);put(g('snap-0'),at(12,'power'),-13,rate=1.4);put(g('radtick-0'),at(12,'heat'),-16)
for i in range(3):put(g('fabric-1'),at(12,'but')+.15+.68*i,-13,rate=.7,ln=.5,fo=.2)
w=at(13,'and')
for i in range(int((w-E(13))/.9)):snore(E(13)+.9*i,-19)
ez=at(13,'easy');put(g('wind-0'),w-.15,-17,ln=DUR-w+.15,fi=.15,fo=.05);shiv(w+.1,ez-.05,-12)
for i in range(6):put(g('footstep-%d'%(i%5)),ez-.1+.13*i,-15,rate=1.5,ln=.14,fo=.07)
bark(ez+.35,-15,1.05)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (.02,CH-.25,E(2)-.3,E(3)-.3,E(4)-.3,at(4,'invites')-.3,E(5)-.3,at(5,'damp')-.3,E(6)-.3,at(6,'damp')-.4,E(7)-.3,at(7,'by')-.3,E(8)-.3,E(9)-.3,at(9,'and')-.3,E(10)-.3,E(12)-.3,E(13)-.3,at(13,'and')-.3):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.7*((tm>at(9,'storm')-.1)&(tm<E(11)-.1))-.75*(tm>at(13,'and')-.1);mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music steps back for the storm and for the last line
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
