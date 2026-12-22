# How well a title predicts views: fit on all channels but one, check on that one (needs a.json: id,t,p,v,d,h per video)
import json,re,numpy as np
A=json.load(open('a.json'));A.sort(key=lambda a:a['p'])
F={'home':r'yard|house|basement|lawn|\bhome\b|roof|garage|garden|fence|cabin','animal':r'chicken|mole|fish|tiger|croc|pig|horse|bear|shark|cow|elk|camel|crab|ant\b|hog|sheep','water':r'water|flood|river|\bsea\b|ocean|pond|pool|dam\b','hide':r'hideout|bunker|secret|zombie','instr':r'actually|step by step|works?\b|^how to','why':r'^why','whatif':r'^what if','becomes':r'become|turns? (in)?to','he':r'^(he|she|they)\b','threat':r'before|flood|hurricane|wildfire|storm|cyclone|surviv|escape','ex':r'\bex\b|girlfriend'}
def tmpl(t):
  t=t.lower()
  for k in('hole.*become','become|turn','^what if','^why','^how to','actually','^he |^she |^they '):
    if re.search(k,t):return k
  return ''
cnt={};X=[]
for a in A:
  k=(a['h'],tmpl(a['t']));n=cnt.get(k,0);cnt[k]=n+1
  X.append([bool(re.search(p,a['t'],re.I)) for p in F.values()]+[60<=a['d']<=80,a['d']<45,np.log1p(n) if k[1] else 0])
X=np.array(X,float);y=np.log10(np.array([max(1,a['v']) for a in A]));h=np.array([a['h'] for a in A])
for c in set(h):y[h==c]-=np.median(y[h==c]);
rk=lambda x:np.argsort(np.argsort(x));P=np.zeros(len(y));names=list(F)+['60-80s','<45s','repeat']
def fit(Xa,ya,l=10):
  m=Xa.mean(0);Z=Xa-m;return m,ya.mean(),np.linalg.solve(Z.T@Z+l*np.eye(Z.shape[1]),Z.T@(ya-ya.mean()))
S=[]
for c in sorted(set(h)):
  tr=h!=c;m,b,w=fit(X[tr],y[tr]);P[~tr]=b+(X[~tr]-m)@w
  if (~tr).sum()>=15 and P[~tr].std()>0:S.append((np.corrcoef(rk(P[~tr]),rk(y[~tr]))[0,1],(~tr).sum(),c))
print('leave-one-channel-out rank corr: median %.2f'%np.median([s[0] for s in S]),'positive',sum(s[0]>0 for s in S),'of',len(S));print([(round(a,2),n,c) for a,n,c in sorted(S,reverse=True)])
hit=np.array([a['v']>1e6 for a in A]);top=np.zeros(len(y),bool)
for c in set(h):
  i=np.where(h==c)[0];top[i[np.argsort(-P[i])[:max(1,len(i)//4)]]]=True
print('hit rate: predicted top quarter %.1f%%, rest %.1f%%, all %.1f%%'%(100*hit[top].mean(),100*hit[~top].mean(),100*hit.mean()))
m,b,w=fit(X,y);print(sorted([(round(float(v),2),k) for v,k in zip(w,names)],reverse=True))
# best possible: share of misses in best group
g=(X[:,0]>0)&(X[:,names.index('60-80s')]>0);print('home & 60-80s: n',g.sum(),'>1M %.0f%%'%(100*hit[g].mean()),'<100K %.0f%%'%(100*np.mean([A[i]['v']<1e5 for i in np.where(g)[0]])))
