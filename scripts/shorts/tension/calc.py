import sys;sys.path.insert(0,'.')
from data import *;from statistics import median as md
import math
X=load(F);O=load(N,1)
T=[('<1',[r for r in X if r['v']<1]),('1-5',[r for r in X if 1<=r['v']<5]),('5-10',[r for r in X if 5<=r['v']<10]),('10-20',[r for r in X if 10<=r['v']<20]),('20+',[r for r in X if r['v']>=20]),('наши',O),('>=5',[r for r in X if r['v']>=5]),('>=1',[r for r in X if r['v']>=1])]
def row(t,f):print(f'{t:18}',*[f'{str(f(G)):>10}' for _,G in T])
print(' '*18,*[f'{a}({len(G)})'.rjust(10) for a,G in T])
for h in 'МУЗБП':row('крючок '+h,lambda G:f"{sum(r['h']==h for r in G)}/{len(G)}")
row('ты',lambda G:f"{sum(r['who']=='ты' for r in G)}/{len(G)}");row('обещание',lambda G:f"{sum(r['prom'] for r in G)}/{len(G)}")
row('ты+обещ',lambda G:f"{sum(r['prom'] and r['who']=='ты' for r in G)}/{len(G)}")
row('обещ+b1 3..8',lambda G:f"{sum(r['prom'] and 3<=r.get('b1',99)<=8 for r in G)}/{len(G)}")
row('b1=0',lambda G:f"{sum(r.get('b1',99)==0 for r in G)}/{sum('b1' in r for r in G)}")
for k in('b1','f1','n_','per','hang','calm','open','peak','tail','d'):row(k,lambda G:round(md([r[k] for r in G if r.get(k) is not None]),1))
row('враг',lambda G:f"{sum(r['foe'] for r in G)}/{len(G)}");row('проверка',lambda G:f"{sum(r['test']!='' for r in G)}/{len(G)}")
for e in 'ИШОН':row('конец '+e,lambda G:f"{sum(r['end']==e for r in G)}/{len(G)}")
def rk(a):
    s=sorted(range(len(a)),key=lambda i:a[i]);q=[0]*len(a);i=0
    while i<len(s):
        j=i
        while j+1<len(s) and a[s[j+1]]==a[s[i]]:j+=1
        for t in range(i,j+1):q[s[t]]=(i+j)/2
        i=j+1
    return q
def rho(P):
    a,b=map(rk,zip(*P));m=sum(a)/len(a);n=sum(b)/len(b);return sum((x-m)*(y-n) for x,y in zip(a,b))/math.sqrt(sum((x-m)**2 for x in a)*sum((y-n)**2 for y in b))
for k in('b1','f1','n_','per','hang','calm','open','peak','tail','d','foe','prom'):
    print(k,'ранг чужие/просмотры %.2f'%rho([(r[k],r['v']) for r in X if r.get(k) is not None]),' наши/вход %.2f наши/просмотры %.2f'%(rho([(r[k],r['inn']) for r in O if r.get(k) is not None]),rho([(r[k],r['v']) for r in O if r.get(k) is not None])))
def fis(a,b,c,d):
    n=a+b+c+d;C=math.comb;p0=C(a+b,a)*C(c+d,c)/C(n,a+c);return sum(q for i in range(max(0,a+c-c-d),min(a+b,a+c)+1) if (q:=C(a+b,i)*C(c+d,a+c-i)/C(n,a+c))<=p0*1.0001)
for nm,f in(('ты',lambda r:r['who']=='ты'),('обещание',lambda r:r['prom']==1),('ты+обещ',lambda r:r['prom'] and r['who']=='ты')):
    for A,B in(('>=5','<1'),('>=5','наши'),('>=1','наши'),('<1','наши'),('>=1','<1')):
        a=dict(T)[A];b=dict(T)[B];x=sum(map(bool,map(f,a)));y=sum(map(bool,map(f,b)));print(nm,A,B,f'{x}/{len(a)} {y}/{len(b)} p={fis(x,len(a)-x,y,len(b)-y):.3f}')
for nm,f in(('наши ты',lambda r:r['who']=='ты'),('наши обещание',lambda r:r['prom']==1)):
    print(nm,[md([r[q] for r in O if f(r)==z]) for z in(True,False) for q in('inn','avg','v')])
