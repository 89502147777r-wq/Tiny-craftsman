# The sound of the film of the house for one dollar: python3 scripts/shorts/dollar-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/dollar/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[23][1]+.45;N=int(DUR*SR)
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
# a stone off the wall, the sign, the paper on the door
put(g('birds-0'),0,-25,ln=at(1,'but'),fo=.2);put(g('debris-0'),0,-9,ln=1.1,fo=.6);rocks(.45,5,.6,-7,.8);put(g('paper-0'),at(1,'but')-.1,-10,ln=.9,fo=.4);noise(at(1,"catch")-.1,.9,-16,110,.8,.8)
put(g('pin-0'),E(2)+.05,-12,rate=.8,ln=.2,fo=.1);put(g('wind-0'),at(2,'ruin')-.35,-16,ln=1.8,fi=.2,fo=.4)
o=at(2,'or');creak(o,-10,.7,.85);put(g('gate_latch-0'),o+.85,-6,ln=.4,fo=.2)
a=at(2,'along')+.1;b=E(3)-.15
for k in range(12):put(g('paper-0'),a+(b-a)*k/12.5,-16,rate=1.9,ln=.12,fo=.08)
# the roof in the head, and the real one
rocks(E(3),9,.9,-15,1.2);wh(E(3)+.1,.5,-17)
for k in range(9):put(g('hammer_nail-%d'%(k%8)),E(3)+.7+k*(E(4)-E(3)-1.0)/9,-17,ln=.2,fo=.12)
put(g('lid-0'),E(4)-.1,-11,rate=1.6,ln=.12,fo=.08);[put(g('tile-%d'%(k%6)),E(4)+.05+.16*k,-15,ln=.2,fo=.1) for k in range(8)]
w=at(4,'weight');creak(w-.2,-5,.42,1.3);put(g('wood_crack-0'),w+.1,-8,rate=.7,ln=.6,fo=.3);rocks(w+.15,10,1.3,-12,1.3);put(g('quake-0'),at(4,'pushing'),-10,ln=E(5)-at(4,'pushing'),fi=.1,fo=.3);creak(at(4,'pushing')+.3,-7,.35,1.0)
# rods, nuts, the turnbuckle
a=at(5,'and');put(g('pipe-0'),E(5),-9,ln=.6,fo=.3);noise(E(5),a-E(5)-.1,-16,1900,.8,.5);put(g('metal_hit-0'),a-.12,-9,ln=.4,fo=.3);b=at(5,'together')
for k in range(5):put(g('screwdriver-0'),a+.05+.28*k,-15,rate=.6,ln=.18,fo=.08)
creak(b,-9,.5,1.1);[put(g('metal_hit-1'),b+.35*k,-17,rate=.8,ln=.12,fo=.08) for k in range(4)];put(g('block-1'),E(6)-.15,-7,rate=.6,ln=.4,fo=.3)
put(g('birds-0'),E(6),-22,ln=1.0,fo=.2)
def tear(t):put(g('paper-0'),t,-6,rate=.9,ln=.8,fo=.4);put(g('fabric-1'),t+.05,-15,ln=.4,fo=.2)
tear(at(6,'but')+.35);tear(at(12,'and')+.35)
# a ton of cement, the floor
a=E(7)-.1;b=at(7,'kitchen')
for k in range(9):put(g('thud-0'),a+(b-a)*(k+.6)/9.5,-9-(k%2)*2,rate=1.15,ln=.25,fo=.15)
f=at(7,'floor');creak(f-.5,-7,.4,.6);c=at(7,'caves');put(g('wood_crack-2'),c-.15,-3,rate=.6,ln=.5,fo=.3);put(g('collapse-0'),c,-1,ln=2.1,fo=1.0);put(g('quake-1'),c,-8,ln=1.2,fo=.7);put(g('flood-0'),c+.72,-3,ln=1.3,fi=.01,fo=.9);rocks(c+.1,10,1.2,-9,.7)
# under the floor
put(g('pin-0'),E(8)+.02,-10,rate=1.6,ln=.1);[put(g('drip-%d'%(k%2)),E(8)+.5+.62*k,-11,ln=.5,fo=.3) for k in range(5)];noise(at(8,"there's"),E(9)-at(8,"there's"),-19,150,.9,.4);put(g('bucket_pour-0'),at(8,'flooded')+.45,-9,ln=.6,fo=.4)
put(g('paper-0'),E(9),-10,ln=.8,fo=.4);wh(E(10)+.15,.5,-17);put(g('concrete-0'),E(10)+.5,-13,ln=E(11)-E(10)-.7,fi=.15,fo=.1);put(g('lid-0'),E(11)-.1,-11,rate=1.6,ln=.12,fo=.08)
noise(E(11),1.6,-13,90,.8,.6);a=at(11,'and');c=at(11,'cracking');creak(a,-9,.35,.9);rocks(a+.3,8,.9,-10,1.2);put(g('wood_crack-1'),c,-5,rate=.55,ln=.5,fo=.3);put(g('bucket_pour-1'),c+.60,-3,rate=.7,ln=.9,fo=.6)
# stone by stone
a=E(12);b=at(12,'and')
for k in range(7):put(g('block-%d'%(k%5)),a+.1+(b-a-.2)*k/7,-8,rate=.9,ln=.3,fo=.2);put(g('mallet-%d'%(k%5)),a+.25+(b-a-.2)*k/7,-14,ln=.15,fo=.1)
a=at(12,'almost');b=E(13)-.35
for k in range(11):put(g('paper-0'),a+(b-a)*k/11,-16,rate=1.9,ln=.12,fo=.08)
# the drought
put(g('crickets-0'),E(13)-.1,-15,ln=E(14)-E(13)+.1,fi=.1,fo=.2);put(g('wind-0'),E(13),-20,ln=2.6,fi=.3,fo=.5)
put(g('tap-0'),E(14)-.1,-12,ln=.35,fo=.25);[put(g('drip-%d'%(k%2)),E(14)+.75+.55*k,-9+-4*k,ln=.4,fo=.2) for k in range(3)];a=at(14,'without');put(g('sand_pour-0'),a,-13,ln=1.4,fo=.5);put(g('shovel_dig-0'),a+.5,-12,ln=.5,fo=.3)
put(g('clocktick-0'),E(15)-.05,-8,rate=1.2,ln=E(16)-E(15),fo=.1)
# water under the floor
a=E(16);creak(a+.5,-9,.8,.7);put(g('plank-0'),a+1.3,-7,ln=.4,fo=.3);a=at(16,"you've");noise(a,1.8,-16,130,.9,.6);[put(g('drip-%d'%(k%2)),a+.3+.55*k,-12,ln=.5,fo=.3) for k in range(4)]
a=E(17);put(g('bucket_pour-0'),a+.14,-5,rate=.85,ln=.6,fo=.3);put(g('water_pour-0'),a+.55,-15,ln=at(17,'haul')-a+.3,fo=.3);creak(a+.5,-14,.9,.9);put(g('drip-1'),at(17,'haul')+.3,-10,ln=.5,fo=.3)
a=at(17,'and')-.1;put(g('plaster-0'),a,-8,ln=.9,fo=.2);c=at(17,'comes');[put(g('plank-%d'%(k%3)),c-.15+.1*k,-12,rate=1.2,ln=.2,fo=.1) for k in range(5)];[put(g('door-0'),c+.4+.15*k,-9,rate=1.2,ln=.25,fo=.15) for k in range(2)]
# the last night
put(g('crickets-0'),E(18)-.05,-14,ln=E(19)-E(18),fi=.1,fo=.3);l=at(18,'lights')+.12;[put(g('pin-0'),l+x,-5-i*3,rate=.7,ln=.15,fo=.1) for i,x in enumerate((0,.13))]
[tone(l+.1+.09*i,1.6,f,f,-19-i,.3,2.4) for i,f in enumerate((523,659,784,1047))]
h=at(19,'signed')+.05;put(g('birds-1'),E(19)-.05,-20,ln=E(20)-E(19),fi=.1,fo=.2);put(g('thud-0'),h,-2,rate=1.1,ln=.3,fo=.2);put(g('paper-0'),h+.05,-14,ln=.3,fo=.2)
# the buckets
put(g('wind-0'),E(20)-.05,-15,ln=E(21)-E(20)+.1,fi=.1,fo=.3);d=at(20,'dozens');wh(d-.1,.7,-18);[put(g('metal_hit-%d'%(k%2)),d+.1+.13*k,-17-(k%3)*2,rate=.55+.05*(k%4),ln=.2,fo=.15) for k in range(10)]
noise(E(21),E(22)-E(21),-17,140,.9,.4);[put(g('drip-%d'%(k%2)),E(21)+.3+.6*k,-11,ln=.5,fo=.3) for k in range(5)]
put(g('wind-0'),E(22),-16,ln=E(23)-E(22),fi=.1,fo=.3);put(g('metal_hit-0'),at(22,'waiting'),-15,rate=.55,ln=.3,fo=.2)
a=E(23)+.12;put(g('gate_latch-1'),a,-6,ln=.5,fo=.3);[put(g('gate_latch-0'),a+.45+.26*k,-13,rate=1.3,ln=.12,fo=.08) for k in range(4)]
for n in (2,5,7,9,12,13,15,18,21,22):wh(E(n)-.2,.45,-23)
al=at(18,'lights')
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
# music: our own — a low chord that breathes, a slow bell; quiet where nothing moves, gone before the last question
tm=np.arange(N)/SR;mu=np.zeros(N);CH=[(49,73.4,116.5,146.8),(58.3,87.3,116.5,146.8),(38.9,77.8,116.5,155.6),(43.7,87.3,110,130.8)];B=4.4
for k in range(int(DUR/B)+1):
  a=int(k*B*SR);n=min(N-a,int((B+1.2)*SR))
  if n<=0:break
  q=np.arange(n)/SR;en=np.minimum(1,q/1.1)*np.minimum(1,np.maximum(0,(B+1.2-q))/1.2);c=CH[k%4]
  mu[a:a+n]+=en*sum((np.sin(2*np.pi*f*q)+.6*np.sin(2*np.pi*f*1.004*q+1)+.25*np.sin(2*np.pi*2*f*q))*w for f,w in zip(c,(1,.7,.45,.35)))
  for h,(o,f) in enumerate([(0,c[3]*4),(1.2,c[2]*4),(2.4,c[3]*4),(3.6,c[1]*8)]):
    i=a+int(o*SR);m=min(N-i,int(1.6*SR))
    if m>0:z=np.arange(m)/SR;mu[i:i+m]+=.34*np.exp(-z*3.2)*np.minimum(1,z/.004)*(np.sin(2*np.pi*f*z)+.3*np.sin(2*np.pi*2.01*f*z))
mu/=np.sqrt((mu**2).mean());mu*=.0165
env=1-.7*((tm>E(8)-.2)&(tm<at(8,'flooded')))-.6*((tm>E(15)-.1)&(tm<E(16)+1))-.7*(tm>E(23)-.25);mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
