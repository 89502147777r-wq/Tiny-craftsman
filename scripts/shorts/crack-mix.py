# The sound of the film of the crack: python3 scripts/shorts/crack-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/crack/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[20][1]+.35;N=int(DUR*SR)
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
# the picture, the finger along the crack, the paper
put(g('fabric-0'),0,-13,ln=.5,fo=.3);put(g('plank-0'),.02,-13,rate=.8,ln=.35,fo=.25);put(g('creak-0'),.25,-14,rate=.8,ln=.7,fo=.4);put(g('pin-0'),.35,-16,rate=1.3,ln=.2,fo=.1);put(g('fabric-1'),.9,-17,ln=.5,fo=.3)
noise(E(2)+.35,1.5,-22,3200,.6,.8);put(g('paper-0'),at(3,'day')-.1,-10,ln=.9,fo=.4)
for k in range(5):put(g('pin-0'),at(2,"somebody's")+.1+.42*k,-26,rate=1.8,ln=.06,fo=.04)
# filler, roller, it is back
f=at(4,'fill');put(g('plaster-0'),E(4)-.1,-9,ln=at(4,'paint')-E(4)-.1,fi=.05,fo=.15);put(g('paint-0'),at(4,'paint')-.2,-9,ln=at(4,'month')-at(4,'paint')+.25,fo=.15)
put(g('clocktick-0'),at(4,'month')+.1,-14,rate=1.8,ln=.7,fo=.2)
def crk(t,d,db=-9):put(g('wood_crack-%d'%(int(t*10)%3)),t,db,rate=.75,ln=min(d,.5),fo=.3);creak(t,db-5,.33,d);[put(g('stone-%d'%(i%4)),t+.1+.11*i,db-10-i,rate=1.9,ln=.06,fo=.04) for i in range(4)]
crk(at(4,'back')-.15,.6,-7);crk(at(4,'longer')-.3,.6,-9)
# the phone, the mesh, a hand on the wall
put(g('radtick-0'),E(5)+.05,-14,ln=.12);put(g('tape-0'),at(5,'put')-.25,-8,ln=E(6)-at(5,'put')-.2,fo=.15);put(g('thud-0'),E(6)+.05,-18,rate=1.6,ln=.2,fo=.15);noise(E(6)+.1,.9,-20,2600,.7,.8)
crk(at(6,'crack')-.05,at(6,'beside')-at(6,'crack')+.3,-5)
p=at(6,'now')+.25
for k in range(7):noise(p+.17*k,.15,-14,4200,.5,.7,k)
# the door that sticks, the plane, the latch
creak(E(7)-.1,-11,.8,.9);w=at(7,"won't")
for k,t in enumerate((w+.02,w+.55)):put(g('door-1'),t-.04,-4-k,rate=.9,ln=.4,fo=.3);put(g('thud-0'),t,-8,rate=.9,ln=.3,fo=.2)
s=at(7,'shave')-.1
for k in range(4):
  if s+.62*k<at(7,'until')-.1:noise(s+.62*k,.40,-6,2900,.9,.6,k);noise(s+.62*k,.40,-10,900,.6,.6,k+9)
put(g('door-0'),at(7,'until')+.34,-6,ln=.5,fo=.3);put(g('gate_latch-0'),at(7,'until')+.44,-9,ln=.3,fo=.2)
# the ball
r=E(8)+.35;put(g('rake_loop-0'),r,-27,rate=.5,ln=.3);noise(r,2.3,-15,260,.8,.4);b=E(8)+2.55;put(g('block-1'),b,-9,rate=1.6,ln=.15,fo=.1);put(g('block-1'),b+.6,-17,rate=1.7,ln=.12,fo=.08)
# under the floor
c=E(9);put(g('turf-1'),c,-12,ln=.5,fo=.3);put(g('turf-3'),c+.6,-12,ln=.5,fo=.3);j=at(9,'jack')
for k in range(3):t=j-.1+.42*k;put(g('pump-0'),t,-15,rate=1.2,ln=.3,fo=.15);put(g('metal_hit-0'),t+.02,-19,rate=.7,ln=.12,fo=.08)
creak(j+.2,-7,.42,1.3);put(g('hydraulic-0'),j-.1,-17,ln=1.3,fo=.3)
wh(E(10)-.1,.7,-23);put(g('turf-2'),at(10,'whole')-.1,-13,ln=.4,fo=.3);put(g('soil_pour-0'),at(10,'goes'),-15,ln=.9,fo=.5)
put(g('foam-0'),E(11)-.05,-8,ln=at(11,'finally')-E(11)+.1,fi=.05,fo=.15);q=at(11,'finally')+.15;rn(q,E(12)-.1,-17);put(g('crickets-0'),q,-24,ln=.9,fo=.2);put(g('snap-0'),at(11,'sleep')-.03,-9,ln=.15,fo=.1)
# after the rain
put(g('water-0'),E(12)-.1,-17,ln=E(13)-E(12),fi=.1,fo=.3)
for k in range(7):put(g('drip-%d'%(k%2)),E(12)+.25+.66*k,-12-(k%3)*2,ln=.4,fo=.2)
noise(at(12,'roots')-.05,.5,-20,1800,.7)
# along the roots to the oak
o=at(13,'outside')+.25;noise(E(13)-.1,o-E(13)+.1,-7,210,1.0,.5);put(g('debris-0'),E(13),-19,ln=1.0,fo=.4);put(g('birds-0'),o,-19,ln=E(14)-o-.05,fi=.1,fo=.15);put(g('wind-0'),o,-22,ln=E(14)-o,fi=.2,fo=.3);put(g('drip-0'),o+.7,-20,ln=.3,fo=.2)
# the saw, the fall, the quiet summer
d=at(14,'down');al=at(14,'all')
def saw(t,ln,db,f0=118):
  n=int(ln*SR);q=np.arange(n)/SR;f=f0*(1-.16*np.minimum(1,q/.3)+.03*np.sin(q*9));p=2*np.pi*np.cumsum(f)/SR;x=sum(np.sin(p*k+k)/k**.8 for k in range(1,16));x=np.tanh(x*1.3)+.35*np.random.RandomState(4).randn(n);put(x,t,db,fi=.05,fo=.2)
saw(E(14)-.1,d+.45-E(14),-11);noise(E(14)-.1,d+.5-E(14),-14,2600,1,.2);put(g('wood_crack-0'),d+.35,-4,rate=.7,ln=.7,fo=.3);put(g('wood_crack-2'),d+.75,-5,rate=.6,ln=.7,fo=.3);noise(d+.5,al-d-.5,-8,900,1.3,.4);put(g('thud-0'),al-.18,-1,rate=.45,ln=.8,fo=.6);put(g('quake-0'),al-.18,-10,ln=.7,fo=.5)
put(g('crickets-0'),al+.35,-17,ln=E(15)-al-.4,fi=.2,fo=.2);put(g('birds-1'),al+.4,-23,ln=E(15)-al-.5,fi=.2,fo=.2)
# the rains
put(g('thunder-0'),E(15)-.05,-8,ln=2.2,fo=1.2);rn(E(15)-.1,E(16)-.05,-17);crk(at(15,"there's")-.05,1.0,-5);put(g('wood_crack-1'),at(15,'wider')-.3,-7,rate=.6,ln=.5,fo=.3);put(g('stone-1'),at(15,'wider')+.02,-14,rate=1.8,ln=.1,fo=.06)
rn(E(16)-.08,E(18)-.08,-10);put(g('thunder-1'),at(16,'look')-.1,-7,ln=2.4,fo=1.4)
for k in range(5):put(g('turf-%d'%(k%5)),E(16)+.1+.45*k,-14,ln=.25,fo=.15)
put(g('snap-0'),E(16)-.02,-14,rate=1.4,ln=.1)
x=E(17);put(g('flood-0'),x+.3,-9,ln=E(18)-x-.35,fi=.6,fo=.1);put(g('water_pour-0'),x+.5,-8,ln=E(18)-x-.55,fi=.5,fo=.1)
# twenty dollars
put(g('birds-0'),E(18)-.05,-22,ln=1.0,fo=.2);put(g('pipe-0'),E(18)+.05,-9,ln=.5,fo=.3);put(g('snap-1'),E(18)+.68,-8,ln=.2,fo=.1);put(g('trowel-0'),E(18)+.95,-16,ln=at(18,'crack')-E(18)-1.05,fo=.15);[(put(g('thud-0'),t,-7,rate=1.25,ln=.2,fo=.15),put(g('concrete_splat-%d'%(i%2)),t,-13,ln=.3,fo=.2)) for i,t in enumerate([E(18)+.85+(at(18,'crack')-.05-E(18)-.85)*(i+.38)/2.99 for i in range(3)])];put(g('cash-0'),at(18,'dollars'),-15,ln=.6,fo=.3)
put(g('clocktick-0'),at(18,'crack'),-15,rate=1.4,ln=E(19)-at(18,'crack')-.2,fo=.2)
u=at(19,'buyer')-.15;put(g('birds-0'),E(19)-.1,-20,ln=u-E(19)+.1,fi=.05,fo=.2);step(u+.1,3,.42,-17);put(g('fabric-0'),at(19,'reaches'),-15,ln=.6,fo=.3);put(g('plank-0'),E(20),-13,rate=.8,ln=.35,fo=.25);creak(E(20)+.2,-13,.6,.9)
for n in (2,3,8,10,13,16,18,19):wh(E(n)-.2,.45,-23)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
# music: our own — a low chord that breathes, a slow bell; quiet where nothing moves, gone before the last question
tm=np.arange(N)/SR;mu=np.zeros(N);CH=[(55,82.4,130.8,164.8),(43.7,87.3,130.8,174.6),(49,73.4,123.5,146.8),(41.2,82.4,123.5,164.8)];B=4.8
for k in range(int(DUR/B)+1):
  a=int(k*B*SR);n=min(N-a,int((B+1.2)*SR))
  if n<=0:break
  q=np.arange(n)/SR;en=np.minimum(1,q/1.1)*np.minimum(1,np.maximum(0,(B+1.2-q))/1.2);c=CH[k%4]
  mu[a:a+n]+=en*sum((np.sin(2*np.pi*f*q)+.6*np.sin(2*np.pi*f*1.004*q+1)+.25*np.sin(2*np.pi*2*f*q))*w for f,w in zip(c,(1,.7,.45,.35)))
  for h,(o,f) in enumerate([(0,c[3]*4),(1.2,c[2]*4),(2.4,c[3]*4),(3.6,c[1]*8)]):
    i=a+int(o*SR);m=min(N-i,int(1.6*SR))
    if m>0:z=np.arange(m)/SR;mu[i:i+m]+=.34*np.exp(-z*3.2)*np.minimum(1,z/.004)*(np.sin(2*np.pi*f*z)+.3*np.sin(2*np.pi*2.01*f*z))
mu/=np.sqrt((mu**2).mean());mu*=.0165
env=1-.75*((tm>al+.1)&(tm<E(15)-.1))-.6*((tm>at(11,'sleep')-.05)&(tm<E(12)-.1))-.7*(tm>E(20)-.25);mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
