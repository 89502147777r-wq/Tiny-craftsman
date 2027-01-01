# The sound of the film of what the one-dollar house costs: python3 scripts/shorts/cost-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/cost/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[18][1]+.55;N=int(DUR*SR)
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
# 1: the corner of the roof comes down at frame 0, three plates are struck out
put(g('wood_crack-0'),0,-3,rate=.7,ln=.5,fo=.3);put(g('debris-0'),.05,-4,ln=1.5,fo=.8);[put(g('tile-%d'%(k%6)),.25+.13*k,-11,ln=.25,fo=.15) for k in range(9)]
for h in (at(1,'all')+.05,at(1,'three',1)+.02,at(1,'back')-.05):put(g('thud-0'),h,-3,rate=1.3,ln=.25,fo=.15);put(g('paper-0'),h-.08,-13,rate=1.6,ln=.15,fo=.08)
put(g('mallet-1'),at(2,'four')+.03,-5,ln=.2,fo=.1);tb=at(2,'roof')-.1;creak(tb-.5,-6,.45,.7);crash(tb+.45);[put(g('tile-%d'%(k%6)),tb+.7+.11*k,-12,ln=.2,fo=.1) for k in range(8)]
d=at(2,'door');creak(d-.5,-8,.8,.6);put(g('thud-0'),d+.38,0,rate=.75,ln=.6,fo=.4);put(g('plank-0'),d+.39,-4,ln=.4,fo=.3);rocks(at(2,'open'),5,.7,-14,1.3)
# 3: the roof in the head
wh(E(3)+.1,.5,-17)
for k in range(8):put(g('hammer_nail-%d'%(k%8)),E(3)+.45+k*(E(4)-E(3)-.7)/8,-16,ln=.2,fo=.12)
put(g('lid-0'),E(4)-.1,-9,rate=1.6,ln=.12,fo=.08);cash(E(4)+.05,.75)
# 4, 5: the night, the ceiling
a=at(4,'and');c=at(5,'rotten')-.55;rn(a-.1,at(5,'lying')-.1,-9);put(g('thunder-0') if os.path.exists(A+'thunder-0.mp3') else g('quake-0'),a+.5,-4,ln=2.2,fo=1.0);drips(at(4,'pours')-.9,c,-10,.27);creak(c-1.1,-6,.4,1.0);crash(c+.55);put(g('flood-0'),c+.6,-7,ln=1.0,fo=.7);drips(at(5,'lying'),E(6),-10,.45)
# 6: the chisel; the wall pours
tp=at(6,'and')-.15;th=E(6)+.45;per=(tp-th)/3.
for k in range(4):strike(th+per*(k+.28),-3);rocks(th+per*(k+.28)+.1,2,.2,-15,1.6)
creak(tp-.3,-12,.5,.5);put(g('debris-0'),tp+.15,-3,ln=2.2,fo=1.0);rocks(tp+.2,16,2.2,-7,.9);put(g('gravel_pour-0') if os.path.exists(A+'gravel-0.mp3') else g('sand_pour-0'),tp+.3,-9,ln=1.9,fo=.6)
# 7, 8: what is inside; mortar, pins
put(g('sand_pour-0'),E(7)+.1,-13,ln=E(8)-E(7)-.3,fi=.2,fo=.3);rocks(at(7,'loose')-.1,8,1.3,-12,1.5)
p=at(8,'pin');put(g('concrete-0'),E(8),-9,ln=p-E(8),fi=.1,fo=.1)
for k in range(6):put(g('metal_hit-%d'%(k%2)),p+.12+.13*k,-9-(k%2)*2,rate=.9+.06*k,ln=.25,fo=.18)
n=at(8,'now');[put(g('tile-%d'%(k%6)),n-.05+.1*k,-13,ln=.18,fo=.1) for k in range(11)];cash(n+.1,.8)
# 9, 10: the coat; black
wh(E(9)+.1,.5,-17);put(g('plaster-0'),E(9)+.5,-11,ln=at(9,'seal')-E(9)-.6,fi=.1,fo=.1);put(g('lid-0'),at(9,'seal')-.02,-9,rate=1.6,ln=.12,fo=.08);put(g('plaster-0'),at(9,'seal')+.1,-8,rate=.9,ln=.95,fo=.2)
noise(E(10),1.9,-11,110,.9,.7);cash(at(10,'black'),.5);put(g('wind-0'),E(10),-14,ln=2.2,fi=.3,fo=.5);drips(at(10,'old'),E(11),-9,.46);noise(at(10,'and'),E(11)-at(10,'and'),-15,140,.9,.5)
# 11: off with it, the digger, the pipe
d=at(11,'dig');[strike(E(11)+.05+.27*k,-6) for k in range(int((d-E(11))/.27))];rocks(E(11)+.1,10,1.4,-9,1.0);r=at(11,'rips')+.1
en=next((f for f in ('excavator-0','engine-0','diesel-0') if os.path.exists(A+f+'.mp3')),None)
if en:put(g(en),d-.15,-9,ln=E(12)-d+.1,fi=.15,fo=.3)
else:noise(d-.15,E(12)-d+.2,-9,85,.6,.25);noise(d-.15,E(12)-d+.2,-14,240,.5,.25,2)
put(g('shovel_dig-0'),d+.3,-7,rate=.7,ln=.9,fo=.4);put(g('sand_pour-0'),d+.7,-9,ln=1.3,fo=.5);cash(d,.6);put(g('pipe-0'),r,0,rate=.8,ln=.7,fo=.4);put(g('wood_crack-1'),r,-3,rate=.9,ln=.4,fo=.25);rocks(r+.1,5,.5,-9,1.1);put(g('bucket_pour-0'),r+.15,-4,rate=.75,ln=.9,fo=.5)
# 12: the sewer
put(g('water_pour-0'),E(12),-8,rate=.8,ln=at(12,'and')-E(12),fo=.1);noise(at(12,'and'),E(13)-at(12,'and'),-13,120,.9,.4);drips(at(12,'and')+.1,E(13),-10,.5)
# 13, 14: the phone
put(g('crickets-0'),E(13),-17,ln=E(15)-E(13),fi=.2,fo=.1);cash(E(13),.7);h=at(14,'up')+.02
def buzz(t,d,db):
  n=int(d*SR);q=np.arange(n)/SR;put(np.sign(np.sin(2*np.pi*168*q))*.5+np.sin(2*np.pi*168*q)+np.random.RandomState(3).randn(n)*.12,t,db,fo=.04)
for t in (at(13,'when')+.05,at(13,'when')+.55,at(13,'with')+.55,at(13,'give')-.1,at(13,'and')+.1,E(14)-.1):buzz(t,.34,-11 if t<at(13,'with') or t>E(14)-.2 else -19)
creak(at(13,'give')+.15,-8,.9,1.2);put(g('gate_latch-0'),at(13,'give')+.08,-7,ln=.3,fo=.15);put(g('pin-0'),h,-3,rate=.7,ln=.15,fo=.1)
# 15: everything goes right
a=E(15);put(g('pipe-0'),a+.2,-7,ln=.5,fo=.3);put(g('sand_pour-0'),a+.35,-9,ln=.7,fo=.2);w=at(15,'windows');creak(w-.05,-10,1.2,.4);[put(g('plank-1'),w+.5+.07*k,-8,ln=.25,fo=.15) for k in range(2)];cash(w,.4);k0=at(15,'kitchen')-.2;[put(g('block-%d'%(k%5)),k0+.1+.07*k,-13,rate=1.3,ln=.2,fo=.1) for k in range(8)]
b=at(15,'bathroom')+.22;put(g('thud-0'),b,-3,rate=.9,ln=.4,fo=.25);put(g('metal_hit-0'),b,-13,rate=.5,ln=.8,fo=.6);cash(b+.05,.5)
al=at(15,'lights');put(g('crickets-0'),at(15,'and'),-15,ln=E(16)-at(15,'and'),fi=.1,fo=.3);[put(g('pin-0'),al+.1+x,-5-i*3,rate=.7,ln=.15,fo=.1) for i,x in enumerate((0,.13))];[tone(al+.2+.09*i,1.6,f,f,-19-i,.3,2.4) for i,f in enumerate((523,659,784,1047))]
# 16…18: morning, the bill, the next one
put(g('birds-0'),E(16),-18,ln=E(18)-E(16)+1,fi=.3,fo=.5);put(g('thud-0'),at(16,'thousand')+.3,-4,rate=.7,ln=.5,fo=.4);wh(at(16,'finished')-.2,.6,-17);put(g('wind-0'),E(17),-16,ln=E(18)-E(17)+2,fi=.3,fo=.8);[put(g('mallet-1'),at(17,'sign')+x,-2,rate=.8,ln=.3,fo=.2) for x in (-.55,-.25,.05)];[(put(g('thud-0'),h,-4,rate=1.3,ln=.25,fo=.15),put(g('paper-0'),h-.08,-13,rate=1.6,ln=.15,fo=.08)) for h in (at(18,'people'),at(18,'already')+.05,at(18,'back'))];creak(E(18),-12,.7,.8);t=at(18,'do')+.25
put(g('wood_crack-0'),t,-7,rate=.8,ln=.4,fo=.3);[put(g('tile-%d'%(k%6)),t+.75+.09*k,-8,ln=.25,fo=.15) for k in range(4)]
for n in (2,5,7,10,13,16,17):wh(E(n)-.2,.45,-23)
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
env=(.75+.5*tm/DUR)*(1-.6*((tm>at(10,'old')-.1)&(tm<E(11)))-.75*((tm>E(14)-.1)&(tm<E(15)))-.6*(tm>at(18,'do')-.15));mu*=np.convolve(env,np.ones(9600)/9600,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
