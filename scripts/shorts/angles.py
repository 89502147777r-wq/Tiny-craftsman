# The camera's ANGLES of a film (speed alone hides a view that only slides nearer and further): python3 scripts/shorts/angles.py <film> [git revision]
# A view is «the same» while the side angle stays within 20°, the height within 15° and the distance within 1.5 times. The formula: no view longer than 5 s.
import re,json,sys,math,subprocess,os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..');f=sys.argv[1];p=f'src/shorts/{f}/film.js'
s=subprocess.run(['git','-C',R,'show',f'{sys.argv[2]}:{p}'],capture_output=True,text=True).stdout if len(sys.argv)>2 else open(f'{R}/{p}').read()
d=json.load(open(f'{R}/src/shorts/{f}/voice.json'));L=[None]+d['lines'];W=d['words']
def at(n,w,k=0): return [a[0] for a in W if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w][k]
class N: pass
T=N();[setattr(T,k,at(int(n),w,int(i or 0))) for k,n,w,i in [(k,n,w.strip('"'+"'"),i) for k,n,w,i in re.findall(r"""(\w+): at\((\d+), ('[^']+'|"[^"]+")(?:, (\d))?\)""",s)]]
S=[l and l[0] for l in L]
if f=='dogs': S=[0]+S[2:10]+[at(9,'until')]+S[10:]   # its opening line was split in two: the film counts lines the old way
DUR=float(L[-1][1])+(.7 if f=='bunker' else .8);CL=[T.climb-.62,T.climb-.30,T.climb+.42,T.lunch+.02] if hasattr(T,'lunch') else []
def O(g,a,e,r): a,e=math.radians(a),math.radians(e);return [[g[0]+r*math.sin(a)*math.cos(e),g[1]+r*math.sin(e),g[2]+r*math.cos(a)*math.cos(e)],g]
CC={m[0]:eval(re.sub(r'(T\.\w+)',r'\1',m[1]),{'T':T,'S':S,'c':.1}) for m in re.findall(r'\b(C(?:\d+[a-z]?|H)) = ([ST][^,;]*)',s)} if f in('wood','dogs','horse') else {};K=s[s.index('const K = [')+10:];K=re.sub(r'//.*','',K[:K.index('\n];')+2]).replace('...','*');
class P: x,y,z=3.75,0,.1
class P1: x,y,z=-1.7,0,-1.9
class PE: x,y,z=-1.7+.4078*.95*3.6,0,-1.9+.9131*.95*3.6
def Om(o,k): return lambda x,y,z,a,e,r: O([o[0]+x*k,o[1]+y*k,o[2]+z*k],a,e,r*k)
mF=re.search(r'const FR0 = (\[.*?\]);',s)
if mF: K=K.replace('*FR0',mF[1][1:-1])
K=eval(K,{**({k:float(v) for k,v in re.findall(r'\b([A-Z][A-Z0-9]*) = (-?[\d.]+)\b',s+open(f'{R}/src/shorts/{f}/scene.js').read())} if f in ('duck','mole') else {}),'FOOTH':-17.3,'NSW':S[16]-.12 if len(S)>16 else 0,'H':getattr(T,'taller',0)+.1,'V':lambda *a:list(a),'dip':lambda s,x,z:[[s-.06,[x,1.7,z+1.4],[x,0,z],48],[s-.02,[x+.05,1.7,z+1.45],[x+.05,0,z],48]],'OM':Om((.6,0,0),.46),'OH':Om((-5.4,0,-1.2),1),'F2':2.8,'BD':[-.35,3.4,-2.1],'SEC5':.9,'SEC6':1.6,'mix':lambda a,b,u:a+(b-a)*u,'P1':P1,'p1e':PE,'KC':[3.75,.52,-.25],'K0':P,'ZO':-.185,**CC,'T':T,'S':S,'DUR':DUR,'E0':S[12]-.12,'O':O,'CL':CL,**({'POP':T.dirt-.02,'SIT':T.gone+.36} if hasattr(T,'rebar') else {}),'GX':.45,'GZ':-.72,'ZF':-2.06,'RF':2.43,'KH':type('Q',(),{'x':.1,'y':1.13})})
def V(k):
  v=[a-b for a,b in zip(k[1],k[2])];r=math.hypot(*v);return math.degrees(math.atan2(v[0],v[2])),math.degrees(math.asin(v[1]/r)),r
def view(t):
  i=max(j for j,k in enumerate(K) if k[0]<=t);j=min(i+1,len(K)-1);u=0 if i==j else (t-K[i][0])/(K[j][0]-K[i][0]);u=u*u*(3-2*u)
  return V([t]+[[a+(b-a)*u for a,b in zip(K[i][q],K[j][q])] for q in (1,2)])
D=.1;X=[view(i*D) for i in range(int(DUR/D))];o=[];i=0
while i<len(X):
  j=i
  while j<len(X):
    c=list(zip(*X[i:j+1]))
    if max(c[0])-min(c[0])>20 or max(c[1])-min(c[1])>15 or max(c[2])>1.5*min(c[2]): break
    j+=1
  o.append((round((j-i)*D,1),round(i*D,1)));i=j
fr=sum(abs(x[0])<=10 and abs(x[1])<=12 for x in X)/len(X);hi=sum(x[1]>=15 for x in X)/len(X)
print(f,'views',len(o),'| longest, s (from):',sorted(o)[::-1][:5],'| straight from the front %.0f%% | from above (15° and more) %.0f%%'%(100*fr,100*hi))
bad=[x for x in o if x[0]>5];print('BAD: held longer than 5 s' if bad else 'ok',bad)
