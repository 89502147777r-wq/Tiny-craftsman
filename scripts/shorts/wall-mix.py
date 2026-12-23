# The sound of the retaining-wall film: python3 scripts/shorts/wall-mix.py <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,json,subprocess,numpy as np,soundfile as sf
SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+'src/shorts/wall/voice.json'));L=[None]+D['lines'];W=D['words'];DUR=L[15][1]+.6;N=int(DUR*SR)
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
# the same times as in film.js
F1=at(2,'slide')+.05;F2=at(4,'tips')+.12;HIT=F2+.95
put(g('birds-0'),0,-27,ln=L[2][0],fi=.1,fo=.6);put(g('birds-1'),L[3][0]+.2,-28,ln=L[4][0]-L[3][0],fi=.4,fo=.5);put(g('birds-0'),L[9][0]+.3,-28,ln=L[12][0]-L[9][0]-.3,fi=.5,fo=.6);put(g('birds-1'),L[13][1],-25,ln=DUR-L[13][1],fi=.5,fo=.1)
for a,b,d in ((at(2,'rains')-.35,L[3][0],-15),(L[4][0]+.1,L[6][0],-16),(L[7][0],L[9][0]+.1,-17),(L[12][0]-.2,L[13][0]+.2,-16)):put(g('rain-0'),a,d,ln=b-a+.3,fi=.3,fo=.5)
put(g('thunder-0'),at(2,'rains')-.05,-7,ln=2.4,fo=1);put(g('thunder-1'),at(4,'week')-.1,-9,ln=2.4,fo=1);put(g('thunder-0'),L[7][0]+.05,-10,ln=2.2,fo=1)
t=.12;i=0
while t<at(1,'fill'):put(g('block-%d'%(i%5)),t,-7);t+=.526;i+=1
put(g('soil_dump-0'),at(1,'fill')-.1,-9,ln=1.4,fo=.5);put(g('soil_dump-2'),at(1,'dirt'),-11,ln=1.1,fo=.4);put(g('turf-1'),at(1,'flat')-.1,-11)
put(g('creak-0'),at(2,'pushes')-.1,-12,rate=.6,ln=1,fi=.1,fo=.3);put(g('collapse-0'),F1,-3,ln=2.2,fo=1);put(g('thud-0'),F1+.45,-4,rate=.5)
for i in range(16):put(g('block-%d'%(i%5)),F1+.2+i*.07+.05*r.rand(),-9-5*r.rand(),rate=.75+.4*r.rand())
put(g('soil_dump-1'),F1+.4,-8,ln=1.3,fo=.6);put(g('plank-0'),at(2,'patio')-.1,-9)
t=L[3][0]+.1;i=0
while t<at(3,'solid'):put(g('block-%d'%(i%5)),t,-8,rate=.75);put(g('trowel_tap-0'),t+.2,-17,ln=.2,fo=.1);t+=.36;i+=1
put(g('trowel-0'),at(3,'mortar')-.05,-13,ln=.9,fo=.3)
put(g('flood-0'),at(4,"can't"),-19,ln=F2-at(4,"can't")+.3,fi=.5,fo=.3);put(g('creak-1'),F2-.75,-10,rate=.5,ln=1.4,fi=.1,fo=.3);put(g('thud-0'),HIT,0,rate=.42);put(g('quake-1'),HIT-.05,-7,ln=1.4,fo=.8);put(g('collapse-1'),HIT,-9,ln=1.4,fo=.8);put(g('wood_crack-0'),HIT,-7);put(g('flood-0'),HIT+.1,-15,ln=1.2,fo=.8)
put(g('rewind-0'),L[5][0]-.15,-17,ln=.45,fo=.2);put(g('flood-0'),L[5][0]+.3,-22,ln=1.6,fi=.3,fo=.5);put(g('thud-0'),at(5,'car')+.1,-5,rate=.6);put(g('creak-1'),at(5,'leaning'),-13,rate=.6,ln=.9,fo=.3)
put(g('concrete-0'),L[6][0]+.05,-10,ln=at(6,'steel')-L[6][0],fi=.05,fo=.3);put(g('plank-1'),at(6,'steel')-.1,-11);[put(g('rebar-%d'%k),at(6,'steel')+.05+.17*k,-11) for k in range(4)];put(g('thud-0'),at(6,'foot'),-6,rate=.6);put(g('soil_dump-3'),at(6,'buried')-.15,-9,ln=1.5,fo=.4)
put(g('block-2'),at(7,'move')-.5,-13);put(g('creak-0'),at(7,'move'),-18,ln=.5,fo=.2);put(g('applause-0'),at(7,'win')-.1,-20,ln=1.1,fi=.1,fo=.5)
for x in (L[8][0]+.84,at(9,'gone')+.13,L[11][0]-.02,L[14][0]):put(g('thud-0'),x,-13,rate=1.4);put(g('fabric-1'),x-.55,-17,ln=.5,fo=.2)
put(g('concrete_splat-0'),at(8,'swamp')-.05,-10,rate=.8);put(g('concrete_splat-1'),at(8,'knees')-.05,-9,rate=.7);put(g('water-0'),at(8,'swamp'),-21,ln=1.8,fi=.3,fo=.5)
put(g('drill-0'),at(9,'drill')-.1,-9,ln=at(9,'your')-at(9,'drill')+.05,fi=.03,fo=.06);put(g('water_pour-0'),at(9,'your')-.05,-15,ln=at(10,'clog')-at(9,'your'),fi=.05,fo=.5);put(g('flood-0'),at(9,'shoots')-.2,-12,ln=at(9,'gone')-at(9,'shoots')+.8,fi=.08,fo=.7)
put(g('soil_pour-0'),at(10,'dirt')-.1,-14,ln=1.3,fi=.1,fo=.4);put(g('concrete_splat-1'),at(10,'clog'),-11,rate=1.2);put(g('quake-0'),at(10,'sinks')-.1,-10,ln=1.6,fi=.2,fo=.5);put(g('soil_dump-1'),at(10,'swallows')-.1,-7,ln=1.6,fo=.6);put(g('creak-1'),at(10,'swallows'),-14,ln=.6,fo=.2);put(g('thud-0'),at(10,'with',1),-7,rate=.8)
for k in range(3):put(g('shovel_dig-%d'%k),L[11][0]+.05+.55*k,-8)
put(g('fabric-0'),at(11,'cloth')-.05,-8,ln=.8,fo=.3);put(g('pipe-0'),at(11,'pipe')+.02,-7);put(g('gravel_pour-0'),at(11,'gravel')-.2,-5,ln=at(11,'up')-at(11,'gravel')+.5,fo=.4);put(g('turf-2'),at(11,'up')+.3,-12)
put(g('drip-0'),at(12,'falls'),-15,ln=1.2,fo=.4);put(g('water-0'),at(12,'into')-.2,-15,ln=L[13][0]-at(12,'into'),fi=.3,fo=.5);put(g('drip-1'),at(13,'little'),-15,ln=2.6,fo=.6);put(g('mallet-0'),at(13,'standing')-.05,-12)
put(g('applause-0'),L[14][0]+.1,-19,ln=2.2,fi=.2,fo=.9);put(g('water_pour-0'),L[15][0]-.2,-13,ln=DUR-L[15][0]+.2,fi=.4,fo=.15);put(g('waves-0'),at(15,'pool')-.2,-19,ln=DUR-at(15,'pool')+.2,fi=.3,fo=.1);put(g('concrete_splat-0'),at(15,'pool'),-13,rate=1.3)
def wh(t,d=.55,db=-20):   # a soft whoosh for a fast flight: filtered noise
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
for t in (at(1,'fill')-.3,at(2,'rains')-.3,L[3][0]-.15,at(4,'week'),at(4,"can't")-.3,L[5][0]-.2,at(5,'car')-.35,L[6][0],at(6,'foot')-.3,L[7][0]-.1,at(7,'inch')-.3,L[8][0]+.1,at(8,'swamp')-.4,L[9][0]+.1,at(9,'shoots'),at(10,'takes')-.4,at(10,'sinks')-.4,L[11][0],at(11,'cloth')-.4,at(11,'pipe')-.3,at(12,'into')-.3,L[13][0]-.2,at(13,'keep'),L[14][0],L[15][0]-.3,at(15,'neighbor'),at(15,'pool')-.3):wh(t)
v,_=sf.read(sys.argv[1]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=rd('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165
tm=np.arange(N)/SR;env=1-.85*((tm>F1-.1)&(tm<L[3][0]))-.85*((tm>F2-.2)&(tm<L[5][0]))-.9*((tm>at(10,'swallows')-.1)&(tm<L[11][0]))-1.0*(tm>at(15,'neighbor'));mu*=np.convolve(env,np.ones(4800)/4800,'same')   # the music stops where things fall and before the last words
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck)
k=.40;o=v*1.0+fx*k*2.0+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[2]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[2]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[2]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[2]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:|LRA:" ',shell=True,capture_output=True,text=True).stdout)
