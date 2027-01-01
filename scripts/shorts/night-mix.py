# The sound of the film of one night without power: python3 scripts/shorts/night-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/night/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[16][1]+.75;N=int(DUR*SR)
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
T1=at(1,'throw')-.05
fl=at(1,'floods');fire(0,fl,-10);blow(0,E(2),-22);creak(.05,-12,.7,.6);snap(T1,-1);burn(T1,14,.05);bd(fl-.35,E(2)-.05,'flood-0',-5,fi=.2,fo=.3);noise(fl,.9,-14,2400,1.2)
# 2: the storm, the wire, silence
p=at(2,'takes')+.1;blow(E(2)-.2,at(2,'furnace')-.3,-9);put(g('wire-0'),p,-3,ln=.7,fo=.4);[put(g('welding-%d'%(k%2)),p+.06+.2*k,-6-3*k,ln=.18,fo=.1) for k in range(3)];put(g('thud-0'),p+.08,-4,rate=.5,ln=.9,fo=.7)
f=at(2,'furnace');tone(f-.3,1.1,98,42,-15,.5,.6);put(g('metal_hit-0'),f+.75,-17,rate=.8,ln=.3,fo=.2);blow(f-.3,E(3),-23);frost(at(2,'cold')-.2,1.4)
# 3: the kitchen, the bowl, the pipes
blow(E(3),E(4),-22);frost(E(3)+.1,1.5,-16);frost(at(3,"cat's"),1.6,-12);frost(at(3,'pipes')-.1,.8,-13);creak(at(3,'pipes'),-15,1.4,.5);z=at(3,'rip')-.5;creak(z,-8,1.5,1.0);[put(g('metal_hit-0'),z+x,-14+3*k,rate=.7+.1*k,ln=.25,fo=.15) for k,x in enumerate((.35,.8,1.25))];frost(z,1.3,-15)
# 4: last summer, in the game
b=at(4,'were',1);wh(E(4)+.1,.5,-17);put(g('birds-0'),E(4)+.2,-17,ln=max(.5,b-E(4)),fi=.2,fo=.2);[put(g('plank-%d'%(k%3)),E(4)+.45+k*(b-E(4)-.5)/9,-16,rate=1.5,ln=.12,fo=.07) for k in range(9)];frost(b-.25,.5,-9);put(g('glass_break-0'),b+.25,-7,ln=.6,fo=.4);blow(b,E(5),-14)
# 5: the fire, the cat
l=at(5,'light');put(g('fabric-0'),l-.02,-12,rate=1.6,ln=.25,fo=.15);noise(l+.1,.8,-11,500,1.2);fire(l+.1,E(6),-9)
# 6: up the chimney
blow(E(6)-.1,at(6,'fire')-.1,-17);frost(E(6)+.1,1.2,-15);fire(at(6,'fire')-.1,at(6,'up')-.1,-12);noise(at(6,'pulling')-.1,1.2,-14,300);blow(at(6,'up')-.1,E(7),-9)
# 7: the doors
d1=E(7)+.72;d2=E(7)+1.40;slam(d1);slam(d2);[put(g('fabric-%d'%k),t+.35,-9,ln=.3,fo=.15) for k,t in enumerate((d1,d2))];fire(E(7),E(8),-15);blow(at(7,'give'),E(8),-15)
# 8: smoke, the alarm
fire(E(8),at(8,'flames'),-13);noise(at(8,'smoke')-.5,2.2,-17,240,1.0);[put(g('footstep-%d'%k),E(8)+.45+.24*k,-25,rate=1.9,ln=.1,fo=.06) for k in range(4)];a=at(8,'alarm');alarm(a,int((at(9,'window')+.4-a)/.5)+1,-15)
# 9: the window
w=at(9,'window')-.1;put(g('creak-1'),w,-8,rate=1.2,ln=.35,fo=.15);put(g('thud-0'),w+.28,-8,rate=1.3,ln=.3,fo=.2);blow(w+.1,E(10)-.1,-6);noise(at(9,'heat')-.2,1,-15,500)
# 10: the pipe
k=at(10,'cracks');clock(E(10),k,-16);put(g('wood_crack-1'),k,0,rate=.7,ln=.5,fo=.35);put(g('metal_hit-0'),k+.01,-7,rate=.6,ln=.6,fo=.45);q=at(10,'pipe')+.02;put(g('metal_hit-1'),q,-5,rate=.8,ln=.5,fo=.4);put(g('glass_break-1'),q+.03,-13,rate=1.4,ln=.4,fo=.3);frost(q+.2,1.4,-12);creak(at(10,'plugging'),-10,1.3,1.0);z=at(10,'melts');bd(z,at(10,'under')+.5,'flood-0',-6,fi=.5,fo=.3)
# 11: drained; the cold comes
q0=at(11,'drain')-.35;[(put(g('creak-1'),E(11)+.12+k*(q0-E(11)-.12)/3,-10,rate=1.7,ln=.28,fo=.12),put(g('metal_hit-1'),E(11)+.3+k*(q0-E(11)-.12)/3,-21,rate=1.7,ln=.12,fo=.08)) for k in range(3)];put(g('water_pour-0'),q0+.1,-8,ln=max(.4,at(11,'safe')-.6-q0),fi=.05,fo=.3);tone(at(11,'safe')-.6,.9,420,140,-20,.6,1);z=at(11,"you're");blow(z-.1,E(12),-13);tone(z-.1,1.5,55,41,-12,.4)
# 12: everything goes in
g0=at(12,'log');put(g('plank-1'),g0+.5,-6,rate=.8,ln=.3,fo=.2);noise(g0+.5,.9,-14,420,1.2);fire(E(12),at(12,'sunrise')-.1,-15);z=at(12,'sunrise');blow(z-.1,at(12,'bookshelf')-.4,-9);wh(z-.05,.4,-17);tone(z+.05,1.0,330,495,-22,.3,.5);put(g('glass_break-0'),at(12,'bookshelf')-.7,-10,rate=1.2,ln=.4,fo=.3);fire(at(12,'bookshelf')-.4,E(13),-9)
for t,n,st in ((at(12,'bookshelf')-.05,14,.035),(at(12,'chairs')-.06,16,.03),(at(12,'table')-.02,14,.03)):snap(t,-2);burn(t,n,st,-8)
# 13: the street
h=at(13,'lights');[put(g('metal_hit-1'),h-.25+x,-9,rate=1.6,ln=.2,fo=.12) for x in (0,.13)];tone(h-.12,1.6,100,120,-18,.6);[tone(h-.1+.09*k,1.4,f0,f0,-17,.25,2.2) for k,f0 in enumerate((392,494,587,784))];bd(E(13),E(14),'wind-0',-18)
# 14: the thaw
bd(E(14),at(14,'ice')-.4,'birds-0',-16);z=at(14,'melts')-.15;[put(g('drip-%d'%(k%2)),at(14,'ice')-.3+.2*k,-10,ln=.35,fo=.2) for k in range(3)];put(g('glass_break-1'),z,-12,rate=1.3,ln=.3,fo=.2);noise(z,at(14,'water')-z+.3,-7,3000,1.3,.4);bd(z,E(15)+.1,'flood-0',-8);bd(at(14,'water')-.3,E(15)+.1,'water_pour-0',-8)
# 15, 16
bd(E(15),E(16),'birds-0',-20);wh(E(15)+.3,.45,-18);[put(g('trowel_tap-0'),E(15)+.6+.28*k,-15,ln=.2,fo=.1) for k in range(4)];bd(E(16),DUR,'birds-0',-24);q=(DUR-.5-E(16)-.35)/3;[(put(g('creak-1'),E(16)+.35+q*k,-11,rate=1.7,ln=.28,fo=.12),put(g('metal_hit-1'),E(16)+.5+q*k,-22,rate=1.7,ln=.12,fo=.08)) for k in range(3)]
for n in (2,5,6,9,10,14,15):wh(E(n)-.2,.45,-23)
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
env=(.75+.5*tm/DUR)*(1-.7*((tm>E(10)-.1)&(tm<at(10,'pipe')))-.8*((tm>E(13)-.1)&(tm<at(13,'lights')-.2))-.6*(tm>E(16)-.1));mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
