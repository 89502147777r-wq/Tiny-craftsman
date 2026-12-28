# The sound of the film of the parcel: python3 scripts/shorts/parcel-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/parcel/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[15][1]+.5;N=int(DUR*SR)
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
def card(t,db=-10,rate=1):put(g('thud-0'),t,db,rate=1.5*rate,ln=.18,fo=.1);put(g('tap-0'),t+.01,db-3,rate=.7*rate,ln=.15,fo=.08)
def wood(t,db=-9,rate=1):put(g('stone-%d'%(int(t*10)%4)),t,db,rate=.8*rate,ln=.25,fo=.14)
def steel(t,db=-9,rate=.7):put(g('gate_latch-%d'%(int(t*13)%3)),t,db,rate=rate,ln=.35,fo=.2);put(g('thud-0'),t,db-1,rate=.8,ln=.3,fo=.2)
def wh(t,d=.5,db=-21):
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);put(np.fft.irfft(X,n)*np.hanning(n)**1.5,t,db)
# the sea all through; packing
put(g('waves-0'),0,-21,ln=DUR,fi=.05,fo=.3);put(g('birds-1'),0,-27,ln=E(5),fi=.05,fo=.5)
put(g('fabric-0'),0,-9,rate=1.3,ln=.4,fo=.2);put(g('sheet-0'),.42,-12,rate=1.2,ln=.4,fo=.15);card(.62,-9);card(.86,-7);put(g('fabric-1'),at(1,'present')-.12,-8,rate=1.5,ln=.35,fo=.2)
put(g('snap-0'),at(2,'mail')-.02,-7,rate=1.4,ln=.15,fo=.08);wood(at(2,'months'),-11);wood(at(2,'birthday')-.05,-9,1.2);wood(at(2,'two'),-9,1.4)
for i in range(5):put(g('footstep-%d'%i),E(3)+.44+.09*i,-14,rate=1.2,ln=.1,fo=.05)
ti=at(3,'ties')
for i in range(6):splash(ti+.26+.115*i,-14,1.1);wood(ti+.27+.115*i,-8,.8+.05*i)
put(g('creak-0'),at(3,'together'),-12,rate=1.2,ln=.4,fo=.2);wood(at(3,'takes')+.1,-10,.7);splash(at(3,'takes')+.12,-15)
for i in range(4):put(g('footstep-%d'%i),E(4)+.1+.2*i,-13,rate=1.1,ln=.12,fo=.05)
card(at(4,'box')+.06,-4,.7);splash(at(4,'box')+.08,-10,.8);put(g('flood-0'),at(4,'goes')-.3,-11,ln=1.2,fi=.3,fo=.4)
for i in range(6):put(g('drip-%d'%(i%2)),at(4,'under')-.2+.1*i,-13,rate=.6+.08*i)
splash(E(5),-13,.8);wood(at(5,'twice')+.1,-8,.7);wood(at(5,'wide')-.1,-7,.6);put(g('creak-0'),at(5,'wide')-.1,-12,ln=.4,fo=.2)
t=at(5,'floats');hv,ar=at(5,'heavy'),at(5,'arms');ph=t*1.15
last=int(ph)
while t<at(5,'up')-.2:
  u=min(1,max(0,(t-hv)/(ar-hv)));f=1.15+(.42-1.15)*u*u*(3-2*u);p=int(t*f)
  if p!=last:splash(t,-13,.9);put(g('creak-1'),t+.1,-19,ln=.3,fo=.15);last=p
  t+=.01
splash(at(5,'up')+.2,-10,.9);wood(at(5,'up')-.05,-12,.6)
en=at(6,'engine');bk=at(6,'back');fl=at(6,'flies');put(g('pump-0'),E(6)-.4,-19,rate=1.6,ln=1.3,fi=.4,fo=.4);steel(en+.05,-6,.9)
for i in range(2):put(g('cord-%d'%i),bk-.12+.16*i,-13,rate=1.2,ln=.2,fo=.08)
ro=at(7,'rolls');put(g('generator-0') if os.path.exists(A+'generator-0.mp3') else g('pump-0'),bk+.2,-12,rate=1.5,ln=ro-bk,fi=.15,fo=.3);put(g('flood-0'),fl,-17,rate=1.2,ln=ro-fl,fi=.4,fo=.3)
put(g('flood-0'),ro-1.0,-6,rate=.75,ln=2.2,fi=.9,fo=1.0);splash(ro+.15,-3,.6);splash(ro+.35,-6,.8);put(g('thud-0'),ro+.12,-7,rate=.5);put(g('sheet-0'),at(7,'almost'),-11,rate=.8,ln=.5,fo=.2);splash(at(7,'present'),-11)
bu,no=at(8,'builds'),at(8,'nose')
for i in range(40):
  t=(i*np.pi)/13
for i in range(int(bu*13/np.pi),int(no*13/np.pi)+1):
  t=i*np.pi/13
  if bu-.05<t<no-.1:put(g('hammer_nail-%d'%(i%5)),t,-9-(i%2)*3,rate=.75,ln=.22,fo=.12)
steel(no+.02,-9,.6);splash(E(9)+.2,-4,.6);splash(E(9)+.35,-7,.8);put(g('creak-0'),E(9)-.1,-10,rate=.6,ln=.7,fo=.3)
a,b=at(9,'street'),at(9,'sky')
for i in range(26):card(a+.2+(b-a)*i/26,-11-(i%3)*2,.8+.012*i)
for i in range(6):put(g('footstep-%d'%(i%5)),at(9,'room')-.6+.24*i,-16,ln=.12,fo=.05)
le=at(10,'leans');wd=at(10,'gust');wh(wd-.1,1.4,-9);wh(wd+.5,1.6,-10);put(g('creak-0'),le-.1,-5,rate=.5,ln=1.5,fi=.05,fo=.4);put(g('creak-1'),le+.6,-9,rate=.6,ln=1.2,fo=.4);splash(le+.5,-9,.6)
mv,bo,sd=at(11,'moves'),at(11,'bottom'),at(11,'stands')
for i in range(12):card(mv+.55+.10*i,-9-(i%3),.6);wh(mv+.02+.1*i,.3,-24)
put(g('creak-0'),bo+.2,-9,rate=.7,ln=1.0,fo=.4);splash(at(11,'straight'),-10,.7)
st,sl,cr=at(12,'storm'),at(12,'slide'),at(12,'crush');put(g('rain-0'),E(12)+.1,-10,ln=E(13)-E(12),fi=.9,fo=.4);put(g('thunder-0'),st-.3,-8,ln=2.6,fo=1);put(g('thunder-0'),sl-.15,-9,rate=1.2,ln=1.6,fo=.8)
for i in range(10):put(g('sheet-0'),sl-.1+.13*i,-15,rate=.6+.03*i,ln=.25,fo=.1);card(sl+.1+.14*i,-11,.7)
put(g('collapse-0'),cr-.05,-6,rate=1.2,ln=1.1,fo=.5)
for i in range(4):put(g('snap-%d'%(i%2)),cr+.07*i,-10,rate=.6+.08*i,ln=.2,fo=.1)
pu,sm,lo=at(13,'puts'),at(13,'same'),at(13,'locks')
for i in range(12):steel(pu+.44+.0195*8*i,-8-(i%3)*2,.62+.03*(i%4))
steel(lo-.2,-7,.55);steel(lo+.22,-8,.6)
for i in range(3):
  t=lo+.19+.16*i;put(g('snap-1'),t,-5,rate=1.2,ln=.16,fo=.08);put(g('gate_latch-0'),t-.02,-8,rate=1.4,ln=.25,fo=.1)
nm=at(14,'moves');rb=at(14,'right');put(g('rain-0'),E(14)-.35,-11,ln=1.3,fi=.2,fo=.45);put(g('thunder-0'),E(14)+.1,-8,ln=1.5,fo=.7);splash(E(14)+.2,-7,.6)
put(g('birds-1'),rb,-20,ln=DUR-rb,fi=.4,fo=.3);op=at(14,'opens');put(g('sheet-0'),op+.12,-10,rate=1.1,ln=.4,fo=.15);card(op+.1,-13);put(g('fabric-0'),at(14,'warm')-.3,-10,rate=1.3,ln=.4,fo=.2);put(g('fabric-1'),at(14,'socks')+.7,-13,ln=.4,fo=.2);card(at(15,'container')+.02,-12)
for t in [E(n)-.2 for n in range(2,16)]+[at(5,'miles')-.4,at(8,'home')-.1]:wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v if v.ndim==1 else v[:,0],np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=1-.7*((tm>ro-1)&(tm<at(7,'almost')))-.6*((tm>le-.2)&(tm<le+1))-.7*((tm>st)&(tm<E(13)-.1));mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=np.convolve(1/(1+(e/.03)),np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
o=v+fx*.76+mu*1.9;act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*.76+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
