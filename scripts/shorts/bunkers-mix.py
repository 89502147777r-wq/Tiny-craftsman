# The sound of the two bunker films: python3 scripts/shorts/bunkers-mix.py <bunker|shelter> <voice.wav> <out.wav> (numpy, soundfile). The voice is not in the repository.
import sys,os,re,json,subprocess,numpy as np,soundfile as sf
F=sys.argv[1];SR=48000;H=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')+'/';A=H+'assets/sounds/';D=json.load(open(H+f'src/shorts/{F}/voice.json'));L=[None]+D['lines'];W=D['words'];NL=len(L)-1;DUR=L[NL][1]+(.7 if F=='bunker' else .8);N=int(DUR*SR)
def at(n,w,k=0): return [a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w][k]
def g(f):
  b=subprocess.run(['ffmpeg','-v','error','-i',A+f+'.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout;return np.frombuffer(b,np.float32).copy()
fx=np.zeros(N+SR*4);r=np.random.RandomState(3)
def put(x,t,db=0,rate=1,ln=None,fi=.01,fo=.05,ss=0):
  if isinstance(x,str): x=g(x)
  x=x[int(ss*SR):]
  if rate!=1:x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
  if ln: n=int(ln*SR);x=np.tile(x,int(np.ceil(n/len(x))))[:n]
  x=x.copy();x/=max(1e-6,np.abs(x).max());a=min(int(fi*SR),len(x)//2);b=min(int(fo*SR),len(x)//2);x[:a]*=np.linspace(0,1,a);x[-b:]*=np.linspace(1,0,b);t=max(0,t);i=int(t*SR);x=x[:len(fx)-i];fx[i:i+len(x)]+=x*10**(db/20)
def span(f,a,b,db,**k):
  if b>a+.1: put(f,a,db,ln=b-a,**{'fi':.15,'fo':.3,**k})
def wh(t,d=.55,db=-20):
  n=int(d*SR);x=np.random.RandomState(int(t*10)).randn(n);X=np.fft.rfft(x);f=np.fft.rfftfreq(n,1/SR);X*=np.exp(-((np.log2(np.maximum(f,1)/700))/1.1)**2);x=np.fft.irfft(X,n)*np.hanning(n)**1.5;put(x,t,db)
def tone(fs,t,db,d=.5,k=6): u=np.arange(int(d*SR))/SR;put(sum(np.sin(2*np.pi*f*u) for f in fs)*np.exp(-u*k),t,db)
def dig(a,b,db=-12,s=.36):
  i=0
  while a<b: put('shovel_dig-%d'%(i%6),a,db);a+=s;i+=1
def debris(a,b,n,db): [put('debris-%d'%(i%4),a+(b-a)*i/n,db-4*r.rand(),rate=.8+.4*r.rand()) for i in range(n)]
quiet=[]   # where the music falls: (from, to, how much is taken away)
if F=='bunker':
  fri=at(1,'friday');cr=at(1,'crushed');up=at(2,'up');top=at(3,'top');lk=at(5,'locks');fall=at(6,'falls');pull=at(7,'pull')
  for a,b,k in ((0,at(1,'morning')-.5,0),(L[3][0],L[5][0]+.3,1),(L[7][0],L[9][0],0),(L[10][0],at(10,'power'),1),(L[12][0]-.1,DUR,0)): span('birds-%d'%k,a,b,-26,fi=.05)
  tone((880,1175),0,-15,.35);tone((880,1175),.32,-16,.35);tone((880,1175),L[12][0]-.05,-16,.35);tone((880,1175),L[12][0]+.27,-17,.35)   # the news
  dig(fri+.3,at(1,'buries')-.05,-8,.2);span('gravel_pour-2',fri+.3,at(1,'buries')-.1,-13);span('hydraulic-0',fri+.6,at(1,'buries')-.1,-17);put('metal_hit-0',at(1,'buries')+.38,-5,rate=.55);put('thud-0',at(1,'buries')+.4,-4,rate=.6);span('gravel_pour-0',at(1,'box')-.3,at(1,'box')+.6,-9);dig(at(1,'box')-.2,at(1,'box')+.5)
  span('rain-0',at(1,'box')+.5,at(1,'morning'),-13);put('creak-0',at(1,'morning')-.1,-5,rate=.6,ln=.9);put('collapse-0',cr-.15,-3,ln=1.5,fo=.6);put('sheet-0',cr-.05,-3,rate=.7,ln=.9);put('metal_hit-1',cr,-4,rate=.5)
  p=at(2,'concrete');span('hydraulic-0',L[2][0],p+.3,-19);put('thud-0',p+.36,-2,rate=.5);span('gravel_pour-1',at(2,'pipe')-.3,at(2,'pipe')+.6,-9);put('block-0',at(2,'round')-.1,-9,rate=.7);put('block-1',at(2,'round')+.3,-9,rate=.7)
  span('rain-0',at(2,'rains')-.2,at(2,'submarine'),-9);put('thunder-0',at(2,'rains')-.05,-8,ln=2.2,fo=1);span('water-0',at(2,'empty'),up,-17);put('flood-0',up-.3,-5,ln=2.0,fo=.7);put('creak-1',up-.2,-8,rate=.6);put('bucket_pour-0',up+.3,-10)
  a=at(3,'piles');span('gravel_pour-2',a-.3,top+.3,-6);span('gravel_pour-0',a,top+.2,-9);put('thud-0',a-.2,-6,rate=.6);dig(a-.2,top,-14)
  for i in range(3): put('sand_pour-%d'%i,at(3,'secret')+.45*i,-11,ln=.9,fo=.4)
  put('metal_hit-0',at(4,'shuts')+.38,-6,rate=.7);put('pipe-0',at(4,'adds')+.4,-7);put('pipe-1',at(4,'pipes')+.2,-6);span('wind-0',at(4,'fresh',1)-.2,at(4,'smell')-.2,-15);span('boil-0',at(4,'smell')-.3,at(4,'out'),-12)
  put('thunder-1',at(5,'black')-.1,-5,ln=2.6,fo=1.2);span('rain-0',at(5,'sky'),L[7][0]-.2,-13);span('hurricane-0',at(5,'black'),fall,-17);put('metal_hit-0',lk+.2,-6,rate=.7);put('gate_latch-0',lk+.5,-7)
  put('thunder-0',at(6,'tree')-.2,-6,ln=1.5,fo=.8);put('wood_crack-0',at(6,'tree'),-4,rate=.8);put('wood_crack-1',fall-.45,-3,rate=.7);put('collapse-1',fall+.05,-1,ln=1.7,fo=.7);put('metal_hit-1',fall+.1,-4,rate=.5);debris(fall,fall+1,6,-9)
  for i in range(5): put('metal_hit-%d'%(i%2),at(6,'yells')-.1+.28*i,-12-(i>2)*5,rate=.6)
  put('cord-0',pull-.2,-12);put('creak-1',pull,-8);span('rake_loop-0',pull,at(7,'away')+.4,-10);debris(pull+.1,at(7,'away')+.3,4,-15);put('metal_hit-0',at(8,'two')+.05,-8,rate=.9);put('gate_open-0',at(7,'away')+.15,-10);put('thud-0',at(8,'two')-.02,-6,rate=.8);put('gate_open-0',at(8,'two')+.1,-12)
  tone((523,659,784),at(9,'movie')-.03,-13,.9,3);put('snap-0',at(10,'power')-.05,-5);u=np.arange(int(.9*SR))/SR;put(np.sin(2*np.pi*(130*u-55*u*u))*np.exp(-u*2),at(10,'power'),-13);span('crickets-0',at(10,'power')+.1,at(10,'bunker'),-17);tone((60,120,180),at(10,'battery')-.1,-14,1.0,2)
  put('applause-0',L[11][0]+.05,-15,ln=2.6,fi=.2,fo=.8);dig(at(12,'zombies')+.35,DUR,-10)
  quiet=[(cr-.3,L[2][0],.9),(up-.3,up+.5,.8),(fall-.5,L[7][0],.95),(at(10,'power')-.05,at(10,'bunker'),1)]
  cuts=[at(1,'buries')-.35,at(1,'morning')-.5,L[2][0],at(2,'round')-.3,at(2,'up')-.1,L[3][0],at(3,'secret')-.3,L[4][0],at(4,'dirt')-.2,at(4,'pipes')-.2,at(4,'out')-.2,L[5][0],at(6,'tree')-.4,at(6,'trapped')-.3,L[7][0]-.2,at(7,'follow'),L[8][0]-.2,L[9][0]-.2,L[10][0]-.2,at(10,'bunker')-.2,at(10,'everyone')-.2,L[12][0]-.2]
else:
  cv=at(1,'caved');ex=at(4,'explodes');i6=at(6,'in');rl=at(7,'roof')
  for a,b,k in ((0,at(2,'rains')-.2,0),(L[5][0],L[8][0]-.2,1),(at(9,'digs')+.2,at(9,'rubber')-.2,0),(L[10][0],at(10,'locks'),1),(L[11][0],L[13][0]-.2,0)): span('birds-%d'%k,a,b,-26,fi=.05)
  dig(.08,1.5,-6,.2);span('gravel_pour-2',.1,1.7,-12)
  for i in range(4): put('metal_hit-%d'%(i%2),at(1,'climbed')-.28+.18*i,-15,rate=1.5)
  for a,db in ((cv-.35,-1),): put('collapse-0',a,db,ln=1.7,fo=.7);put('thud-0',a+.45,db-2,rate=.5);debris(a,a+1.2,7,db-7);put('sand_pour-1',a+.7,db-12,ln=1,fo=.5)
  span('excavator-0',at(2,'digs')-.3,at(2,'bowl')+.1,-9);dig(at(2,'digs')-.2,at(2,'bowl'),-12);span('rain-0',at(2,'rains')-.25,L[3][0]+.2,-8);span('water-0',at(2,'fill')-.5,L[3][0]+.1,-13)
  span('gravel_pour-3',at(3,'gravel')-.25,at(3,'gravel')+.7,-7);span('pump-0',at(3,'pump')-.1,at(3,'dry')+.5,-10);span('water-0',at(3,'pump')+.1,at(3,'dry')+.2,-14)
  for i in range(4): put('rebar-%d'%i,at(3,'steel')-.3+.22*i,-9)
  span('concrete-0',at(3,'pours')-.1,at(3,'floor')+.4,-8);put('concrete_splat-0',at(3,'pours')+.1,-11)
  for i in range(3): put('plank-%d'%i,L[4][0]-.3+.16*i,-8)
  span('rain-0',at(4,'rain')-.2,L[5][0],-19);span('concrete-0',at(4,'pours')-.1,at(4,'pushes')+.2,-7);put('creak-0',at(4,'pushes')-.1,-6,rate=.7);put('creak-1',at(4,'form')-.3,-5,rate=.6);put('wood_crack-2',ex-.2,-3);put('snap-0',ex-.12,0,rate=.8);put('snap-1',ex-.03,-2,rate=.7);put('collapse-1',ex-.05,-2,ln=1.6,fo=.6);put('concrete_splat-0',ex+.1,-3,rate=.7);put('concrete_splat-1',ex+.3,-4,rate=.7)
  for i in range(4): put('metal_hit-%d'%(i%2),at(5,'ties')-.15+.18*i,-10,rate=1.2)
  span('concrete-0',at(5,'now'),at(5,'stops')-.1,-12);put('paper-0',at(5,'stops'),-9)
  for i in range(3): put('plank-%d'%i,L[6][0]-.4+.14*i,-9)
  span('gravel_pour-1',at(6,'pushes')-.15,at(6,'dirt',1),-7);dig(at(6,'pushes')-.1,at(6,'dirt',1),-13);put('creak-0',i6-.35,-6,rate=.55);put('quake-0',i6-.1,-4,ln=1.0,fo=.4);put('thud-0',i6,-2,rate=.5);debris(i6,i6+.7,5,-8)
  dig(L[7][0],at(7,'rebuilds')+.3,-12);span('concrete-0',rl-.4,rl+.4,-8);put('pipe-0',rl-.3,-13)
  a,b=at(7,'four')-.2,at(7,'weeks')+.1;i=0
  while a<b: put('radtick-%d'%(i%3),a,-10);a+=.07;i+=1
  span('gravel_pour-2',at(7,'back')-.55,at(7,'nothing')-.1,-7);span('compactor-0',at(7,'back')-.2,at(7,'nothing')-.1,-17)
  span('rain-0',at(8,'rains')-.3,L[9][0],-13);span('water-0',at(8,'water')-.25,L[9][0]-.1,-13)
  for i in range(8): put('drip-%d'%(i%2),at(8,'water')+.1+.62*i,-10,ln=.8,fo=.3)
  span('excavator-1',at(9,'digs')-.2,at(9,'digs')+.7,-9);dig(at(9,'digs')-.1,at(9,'digs')+.6,-12)
  for i in range(3): put('fabric-%d'%(i%2),at(9,'wraps')-.25+.33*i,-6,ln=.6,fo=.2,rate=.85)
  span('rain-0',at(9,'rubber')-.1,L[10][0],-10);span('gravel_pour-0',at(9,'drop')-.5,at(9,'drop')+.4,-9)
  put('metal_hit-0',at(10,'locks')+.1,-5,rate=.7);put('gate_latch-1',at(10,'locks')+.35,-8);span('crickets-0',at(10,'locks')+.4,at(10,'sunday')-.3,-20)
  a=at(10,'head')-.2;u=np.arange(int(.3*SR))/SR;b=np.sin(2*np.pi*(62*u-55*u*u))*np.exp(-u*13)
  while a<L[11][0]-.2: put(b,a,-3);put(b,a+.2,-7);a+=.82
  put('pipe-0',at(11,'pipes')-.1,-6);put('pipe-1',at(11,'pipes')+.2,-6);span('wind-0',at(11,'fan')-.1,L[12][0]-.2,-13);put('metal_hit-1',L[12][0]-.05,-9,rate=.9);put('applause-0',L[12][0]+.1,-19,ln=2.2,fi=.2,fo=.8)
  for i in range(3): put('glass-%d'%i,at(13,'loves')+.25*i,-14,rate=1.1)
  quiet=[(cv-.3,L[2][0],.9),(ex-.3,L[5][0],.9),(i6-.35,at(6,'because'),.9),(at(8,'water')-.2,at(8,'lunch'),.6),(at(10,'sunday')-.1,L[11][0],1),(at(12,'kill')-.1,L[13][0],1)]
  cuts=[at(1,'sandwich')-.4,at(1,'lunch')-.2,L[2][0],at(2,'fill')-.6,L[3][0],at(3,'pump')-.3,at(3,'steel')-.4,L[4][0],at(4,'pushes')-.3,L[5][0]-.1,at(5,'now')-.2,at(5,'stops')-.2,L[6][0],i6-.4,at(6,'roof')-.3,L[7][0],rl-.4,L[8][0],at(8,'line')-.3,at(8,'concrete')-.3,L[9][0],at(9,'rubber')-.3,L[10][0],at(10,'locks')-.3,at(10,'head')-.3,L[11][0],at(11,'fan')-.3,L[12][0]-.2,L[13][0]-.2]
for t in cuts: wh(t)
v,_=sf.read(sys.argv[2]);v=np.concatenate([v,np.zeros(N)])[:N]
mu=g('shorts/march');mu=mu[np.argmax(np.abs(mu)>.02):];mu=np.tile(mu,9)[:N];mu/=np.sqrt((mu**2).mean());mu*=.0165;tm=np.arange(N)/SR;env=np.ones(N)
for a,b,k in quiet: env=np.minimum(env,1-k*((tm>a)&(tm<b)))
mu*=np.convolve(env,np.ones(4800)/4800,'same')
e=np.sqrt(np.convolve(v**2,np.ones(4800)/4800,'same'));duck=1/(1+(e/.03));duck=np.convolve(duck,np.ones(7200)/7200,'same');fx=fx[:N]*(.36+.64*duck);k=.38;o=v+fx*k*2+mu*1.9
act=e>.03;rms=lambda x:20*np.log10(np.sqrt((x[act]**2).mean()));print('voice over the rest under it, dB: %.1f'%(rms(v)-rms(fx*k*2+mu*1.9)))
sf.write(sys.argv[3]+'.raw.wav',np.stack([o,o],1)/max(1,np.abs(o).max()*1.02),SR)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[3]+'.raw.wav','-af','loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000',sys.argv[3]],check=True)
print(subprocess.run('ffmpeg -hide_banner -i '+sys.argv[3]+' -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:" ',shell=True,capture_output=True,text=True).stdout)
