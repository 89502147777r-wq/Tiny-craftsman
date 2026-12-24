# The sound of the film of the bees: python3 scripts/shorts/bees-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/bees/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[13][1]+.5;N=int(DUR*SR)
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
  a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);i=int(t*SR);x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
g=rd;r=np.random.RandomState(3)
# bees: our own synthesis, many wings near 230 Hz, each wandering a little; near: brighter
def hum(ln,n=26,near=0.,seed=1):
  q=np.random.RandomState(seed);m=int(ln*SR);tt=np.arange(m)/SR;o=np.zeros(m)
  for i in range(n):
    f0=q.uniform(205,262);f=f0*(1+.018*np.sin(2*np.pi*(q.uniform(.4,2.2)*tt+q.rand()))+.008*np.sin(2*np.pi*(q.uniform(4,9)*tt+q.rand())));ph=2*np.pi*np.cumsum(f)/SR+q.rand()*6.28
    am=.55+.45*np.sin(2*np.pi*(q.uniform(.2,1.4)*tt+q.rand()));o+=am*(np.sin(ph)+.6*np.sin(2*ph+1)+(.28+.3*near)*np.sin(3*ph+2)+(.10+.25*near)*np.sin(4*ph))
  return o
def saw(t,ln,db):put(g('drill-0'),t,db,ln=ln,fi=.02,fo=.12)
saw(0,at(1,'and')-.05,-12)
put(g('water_pour-0'),at(1,'honey')-.1,-17,rate=.55,ln=1.3,fi=.05,fo=.4);put(g('concrete_splat-1'),at(1,'honey')+.3,-15,rate=.6)
put(g('metal_hit-0'),at(2,'tap')-.12,-15,rate=1.2,ln=.4,fo=.2);put(g('creak-0'),at(2,'tap')-.02,-19,rate=1.6,ln=.35,fo=.15)
put(g('water_pour-0'),at(2,'free')-.1,-19,rate=.6,ln=1.0,fi=.05,fo=.3)
for i in range(9):put(g('glass-%d'%(i%4)),at(2,'forever')-.55+i*.085,-17,rate=1+.05*i,ln=.25,fo=.15)
B3=at(3,'behind');N3=at(3,'now');put(hum(at(3,'he')-B3+.2,near=0),B3-.1,-19,fi=.4,fo=.4);put(hum(at(3,'cool')-at(3,'fanning')+.7,8,1.,2),at(3,'fanning')-.2,-13,fi=.3,fo=.5)
put(g('snap-0'),N3-.05,-9);put(g('metal_hit-1'),N3+.62,-13,ln=.4,fo=.2);put(hum(at(4,'smells')-N3,30,.6,3),N3-.1,-14,fi=.08,fo=.25)
def spray(t,ln,db):
  n=int(ln*SR);x=np.random.RandomState(5).randn(n);X=np.fft.rfft(x);fq=np.fft.rfftfreq(n,1/SR);X*=np.clip(fq/3500,0,1)**1.5*np.exp(-(fq/11000)**2);put(np.fft.irfft(X,n),t,db,fi=.02,fo=.1)
put(g('thud-0'),at(1,'and')+.70,-12,rate=1.1);put(g('metal_hit-0'),at(1,'and')+.71,-21,rate=1.2,ln=.2,fo=.1)
spray(at(4,'spray')-.12,.75,-13);put(hum(L[5][0]-at(4,'smells')-1.2,30,.5,4),at(4,'smells'),-16,fi=.1,fo=.7);put(g('birds-0'),at(4,'smells'),-24,ln=at(4,'no')-at(4,'smells'),fi=.1,fo=.2)
put(g('creak-1'),at(5,'soft')-.1,-19,rate=.7,ln=.9,fo=.4)
S5=at(5,'sixty');put(g('concrete-0'),S5-.1,-13,rate=.6,ln=at(5,'floor')-S5+.9,fi=.25,fo=.6);put(g('water_pour-0'),at(5,'down')-.1,-15,rate=.5,ln=2.4,fi=.2,fo=.7)
for t,rt in ((at(5,'sixty')+.35,.55),(at(5,'wall',1),.65),(at(5,'out'),.7),(at(5,'floor'),.6)):put(g('concrete_splat-%d'%(int(t*10)%2)),t,-10,rate=rt)
def stick(t,db=-12):put(g('fabric-1'),t,db-3,rate=.8,ln=.4,fo=.2);put(g('concrete_splat-0'),t+.08,db,rate=1.25,ln=.3,fo=.15)
for t in (L[6][0]+.2,at(6,'couch')+.5,at(6,'shoes')-.05,at(6,'shoes')+.45,at(6,'stuck',1)+.35):stick(t)
put(g('creak-0'),at(6,'couch'),-14,ln=.8,fo=.3)
for i in range(26):put(g('footstep-%d'%(i%5)),at(6,'every')+i*.065,-27,rate=2.6,ln=.06,fo=.03)
for i in range(3):put(g('rake-%d'%i),L[7][0]+.12+.3*i,-17,rate=.7,ln=.35,fo=.15)
put(g('water-0'),L[7][0],-20,ln=1.0,fi=.1,fo=.3);put(g('paint-0'),at(7,'paints')-.15,-10,ln=at(7,'good')-at(7,'paints')+.2,fi=.05,fo=.15)
put(g('birds-1'),L[8][0]-.1,-22,ln=at(8,"it's")-L[8][0],fi=.1,fo=.2);put(hum(at(8,"it's")-at(8,'so')+.1,30,.5,5),at(8,'so')-.1,-15,fi=.3,fo=.15)
put(hum(at(9,'she')-at(8,"it's"),26,0,6),at(8,"it's"),-20,fi=.3,fo=.3);put(hum(L[9][0]-at(8,'and',1)+.2,22,0,7),at(8,'and',1),-13,fi=.3,fo=.5)
put(g('thud-0'),at(9,'calls')+.05,-13,rate=1.3);put(g('metal_hit-0'),at(9,'calls')+.08,-19,rate=1.5,ln=.25,fo=.1)
for i in range(4):put(g('footstep-%d'%i),at(9,'beekeeper')-.15+.17*i,-15)
put(g('saw-0'),at(9,'she'),-11,ln=.5,fi=.02,fo=.05);put(g('wood_crack-0'),at(9,'opens')+.40,-11);put(g('sheet-0'),at(9,'opens')+.45,-13,ln=.6,fo=.3)
put(hum(at(10,'takes')-at(9,'opens')-.3,34,.5,8),at(9,'opens')+.45,-14,fi=.15,fo=.5)
t0=at(10,'takes')-.02;sl=(at(10,'closes')-.66-at(10,'takes'))/3   # three slabs into the bucket, then the scraper
for i in range(3):put(g('concrete_splat-%d'%(i%2)),t0+(i+.9)*sl,-12,rate=1.1,ln=.3,fo=.15);put(g('fabric-1'),t0+(i+.1)*sl,-19,rate=.8,ln=.3,fo=.15)
put(g('thud-0'),at(10,'takes'),-16,rate=1.4)
for i in range(3):put(g('rake-%d'%i),at(10,'closes')-.62+.18*i,-14,rate=1.5,ln=.2,fo=.08)
for i in range(2):put(g('drill-0'),at(10,'gap')-.04+.24*i,-15,rate=1.3,ln=.18,fi=.01,fo=.05)
put(g('birds-0'),at(10,'closes'),-24,ln=.9,fi=.05,fo=.1)
spray(at(11,'chasing'),.55,-16)
put(g('birds-1'),L[12][0]-.1,-22,ln=L[13][0]-L[12][0],fi=.1,fo=.2);put(hum(L[13][0]-L[12][0]+.1,16,.4,9),L[12][0]-.1,-19,fi=.1,fo=.2);put(g('applause-0'),L[12][0]+.05,-20,ln=1.4,fi=.1,fo=.6);put(g('glass-1'),at(12,'jar')-.1,-15)
saw(at(13,'other')-.05,at(13,'water')-.2-at(13,'other'),-12);WT=at(13,'water')-.15;put(g('water-0'),WT,-9,ln=DUR-WT,fi=.02,fo=.05);put(g('sprinkler-0'),WT,-14,ln=DUR-WT,fi=.03,fo=.05);put(g('concrete_splat-1'),WT,-11)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (L[2][0]-.2,at(3,'behind')-.1,at(3,'fanning')-.4,at(3,'he')-.2,at(4,'smells')-.2,at(4,'no')-.2,at(5,'nobody')-.2,at(5,'wax')-.3,at(6,'shoes')-.4,at(6,'every')-.1,at(7,'paints')-.4,L[8][0]-.3,at(8,"it's")-.2,at(9,'she')-.2,at(10,'takes')-.2,at(10,'closes')-.2,at(10,'nothing')-.2,at(11,'hard')-.3,L[12][0]-.3,L[13][0]-.3):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.85*((tm>at(5,'nobody')-.1)&(tm<at(6,'couch')))-.75*((tm>at(8,'and',1)-.1)&(tm<at(9,'calls')))-1.0*(tm>at(13,'water')-.25);mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music stops for the heat, for the humming wall and before the last word
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.38;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
