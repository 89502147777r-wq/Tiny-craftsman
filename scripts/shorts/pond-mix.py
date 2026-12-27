# The sound of the film of the fish pond: python3 scripts/shorts/pond-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/pond/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[15][1]+.9;N=int(DUR*SR)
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
def pumps(a,b,db=-19,rate=1.5):put(g('pump-0'),a,db,rate=rate,ln=b-a,fi=.12,fo=.2)
def river(a,b,db=-20):put(g('flood-0'),a,db,ln=b-a,fi=.15,fo=.25)
def splash(t,db=-14,rate=1):put(g('water_pour-0'),t,db,rate=rate,ln=.6,fi=.02,fo=.4)
def crack(t,db=-10,rate=.8):put(g('stone-%d'%(int(t*10)%4)),t,db,rate=rate,ln=.35,fo=.2);put(g('snap-%d'%(int(t*7)%2)),t,db-5,rate=.7,ln=.25,fo=.15)
def dig(a,b):
  k=0
  for i in range(200):
    t=(i+.02)/2.35
    if a<=t<b:put(g('shovel_dig-%d'%(i%7)),t,-9,ln=.32,fo=.15);put(g('soil_pour-%d'%(i%2)),t+.62,-17,ln=.35,fo=.2)
def splash(t,db=-12,rate=1):put(g('water_pour-0'),t,db,rate=rate,ln=.55,fi=.01,fo=.4);put(g('drip-%d'%(int(t*10)%2)),t+.12,db-4,rate=.8)
def unroll(a,b,db=-13):put(g('fabric-0'),a,db,rate=.8,ln=b-a,fi=.03,fo=.15);put(g('sheet-0'),a,db-5,rate=.8,ln=b-a,fi=.05,fo=.2)
mo,md,an=at(1,'morning'),at(1,'mud'),at(2,'and');HB=1.20
put(g('birds-1'),0,-24,ln=E(4),fi=.05,fo=.4)
for i in range(60):   # the goldfish slap in the mud, fewer as he gathers them
  t=.02+.13*i+.045*np.sin(i*7)
  if t<E(2)-.1:put(g('concrete_splat-%d'%(i%2)),t,-8-3*(i%3)-(5 if t>mo else 0),rate=1.6+.2*(i%4),ln=.15,fi=.002,fo=.07)
put(g('water_pour-0'),0,-15,rate=.6,ln=mo+.4,fi=.02,fo=.5)   # the last of the water goes down into the ground
put(g('concrete_splat-0'),HB+.44,-5,rate=.75,ln=.5,fo=.25);put(g('thud-0'),HB+.44,-13)   # he lands in the mud
for i in range(6):
  t=HB+.85+(E(2)-.35-HB-.62)/6*i
  if t<md+.6:put(g('pot-%d'%(i%4)),t,-15,rate=1.2+.08*i,ln=.18,fo=.1);put(g('drip-%d'%(i%2)),t+.02,-13,rate=1.1)
da=at(2,'drank');put(g('water_pour-0'),da-.3,-14,rate=.6,ln=an-da+.3,fi=.2,fo=.2)
co,bl=at(3,'covers'),at(5,'under')
dig(E(3)+.2,co-.62);unroll(co-.2,E(4)-.45);put(g('watering-0'),E(4)-.45,-15,ln=at(4,'sharp')-E(4)+.3,fi=.1,fo=.2)
po=at(4,'pokes');put(g('snap-0'),po-.05,-8,rate=.8,ln=.2,fo=.1);put(g('foam-0'),po,-15,ln=.5,fo=.2);put(g('water_pour-0'),po+.1,-12,rate=.75,ln=at(4,'empty')-po,fi=.05,fo=.3)
for i in range(5):put(g('concrete_splat-%d'%(i%2)),at(4,'empty')+.05+.14*i,-17,rate=1.9,ln=.12,fo=.05)
la=at(5,'lays');unroll(E(5)-.12,la+.08,-16);unroll(la+.12,bl-.1,-11);unroll(bl-.05,at(5,'stones')-.1,-14)
put(g('stone-1'),at(5,'stones')+.05,-15,ln=.3,fo=.15);put(g('fabric-1'),at(5,'reach'),-17,ln=.3,fo=.2);put(g('watering-0'),at(5,'stones')-.1,-20,ln=E(6)-at(5,'stones'),fi=.2,fo=.2)
for i in range(9):put(g('drip-%d'%(i%2)),at(6,'drinking')-.25+.31*i,-13-(i%3),rate=1+.12*(i%4))
put(g('watering-0'),at(7,'stays')-.35,-18,ln=E(8)-at(7,'stays')+.1,fi=.1,fo=.2)
put(g('turf-0'),at(7,'lifts')-.05,-13,ln=.5,fo=.2);se=at(7,'sets')
for i in range(14):put(g('stone-%d'%(i%4)),se+.1+(E(8)-.55-se)*i/14,-12-2*(i%3),rate=.85+.07*(i%4),ln=.25,fo=.12)
for i in range(5):put(g('paper-0'),E(8)+.15+.55*i,-25,rate=1.8,ln=.10,fo=.05)
put(g('water-0'),E(9)-.2,-20,ln=E(10)-E(9),fi=.3,fo=.3)
for i in range(6):put(g('drip-1'),at(9,'full')+.1+.22*i,-18,rate=.6+.05*i)
pu,ro,sp=at(10,'pump'),at(11,'rocks'),at(11,'splash')
put(g('tap-0'),pu-.15,-13,ln=.2,fo=.1);put(g('pump-0'),pu,-17,rate=1.5,ln=at(11,'so')-pu,fi=.1,fo=.3);put(g('water-0'),at(10,'box'),-16,ln=E(11)-at(10,'box'),fi=.2,fo=.3)
for i in range(10):put(g('drip-0'),at(10,'bacteria')-.3+.07*i,-19,rate=1.7+.1*i,ln=.1,fo=.05)
for i in range(5):put(g('drip-1'),E(11)+.1+.36*i,-15,rate=.7+.1*(i%3))
so=at(11,'so')
for i in range(16):put(g('stone-%d'%(i%4)),so+.2+(ro+.15-so)*i/16,-13-2*(i%3),rate=.7+.06*(i%4),ln=.3,fo=.15)
put(g('waves-0'),ro+.1,-26,ln=DUR-ro,fi=.3,fo=.3);put(g('water-0'),ro+.05,-11,ln=E(12)-ro,fi=.2,fo=.3);put(g('water-0'),E(12)-.1,-22,ln=DUR-E(12)+.1,fi=.2,fo=.4);splash(sp,-13)
for i in range(12):put(g('drip-%d'%(i%2)),at(12,'lilies')-.25+.075*i,-15,rate=1.2+.06*i,ln=.15,fo=.08)
put(g('birds-0'),E(13)-.3,-21,ln=E(14)-E(13),fi=.3,fo=.3);he,od=at(13,'heron'),at(13,'orders')
for i in range(6):put(g('footstep-%d'%(i%5)),he-.3+(od-he+.2)*i/6,-19,rate=1.3,ln=.12,fo=.06)
splash(od-.15,-19,1.4);lu=at(13,'lunch');splash(lu+.05,-8,1.2);put(g('snap-1'),lu+.04,-14,rate=1.2,ln=.12,fo=.06)
si,pi=at(14,'sinks'),at(14,'pipe');pp=si+(pi+.4-si)*.62;splash(pp,-8,.75);put(g('pot-0'),pi+.33,-13,rate=.7,ln=.4,fo=.25)
for i in range(6):put(g('drip-0'),at(14,'all')-.1+.09*i,-15,rate=1.3+.1*i,ln=.15,fo=.08)
gi=at(15,'gives')
for i in range(6):put(g('footstep-%d'%(i%5)),gi+.5+.24*i,-18,rate=1.3,ln=.12,fo=.06)
rd_=at(15,'rod');put(g('screwdriver-0'),at(15,'he')-.05,-17,rate=1.6,ln=.7,fo=.2);splash(rd_+.25,-15,1.5);put(g('creak-0'),rd_+.1,-20,rate=1.6,ln=.4,fo=.2)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (HB-.1,E(2)-.2,at(2,'and')-.05,at(2,'neighbor')-.3,E(3)-.2,co-.5,at(4,'sharp')-.4,at(4,'lunch')-.2,E(5)-.2,at(5,'stones')-.2,E(6)-.2,at(6,'because')-.1,E(7)-.15,se-.1,E(8)-.3,E(9)-.25,E(10)-.3,at(10,'box')-.4,E(11)-.3,so-.2,E(12)-.25,he-.4,E(14)-.2,E(15)-.25,at(15,'neighbor')-.45):wh(t,.5,-21)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.75*((tm>lu-.35)&(tm<E(14)-.1))-.6*((tm>at(15,"doesn't")-.1)&(tm<at(15,'he')));mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music steps back for the heron's strike and the last joke
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
