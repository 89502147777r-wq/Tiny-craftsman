"""Same-topic clusters of the niche: does a later Short beat the first one (docs/kopii-protiv-originalov.md).
  S=<scratchpad> python3 -I scripts/shorts/copies.py   # needs $S/cp/all.json: id, ch, cid, date, v, l, dur, t from YouTube Data API (see titles.py)
"""
import json,re,os,math,statistics as st
from collections import defaultdict,Counter
A=json.load(open(os.environ['S']+'/cp/all.json'));A=[a for a in A if 20<=a['dur']<=180]
ch=defaultdict(list)
for a in A:ch[a['cid']].append(a['v'])
SW=set('how a an the to into and of in on with your you for from is it this that why what becomes become turns turn does do did can by at just his her he she they be was are shorts short engineers engineer build built building make made way under inside without using its not but would could when who no old real actually never ever get animation 3d explained'.split())
def tk(t):
    return {re.sub(r'(ies)$','y',re.sub(r's$','',w)) for w in re.findall(r"[a-z]{3,}",re.sub(r'#\w+','',t.lower())) if w not in SW}
for a in A:a['k']=tk(a['t']);a['m']=st.median(ch[a['cid']])
df=Counter(k for a in A for k in a['k']);N=len(A);w=lambda k:math.log(N/df[k])
def sim(a,b):
    i=a['k']&b['k']
    if len(i)<1:return 0
    return sum(map(w,i))/max(1e-9,sum(map(w,a['k']|b['k'])))
P=list(range(N))
def f(x):
    while P[x]!=x:P[x]=P[P[x]];x=P[x]
    return x
inv=defaultdict(list)
for i,a in enumerate(A):
    for k in a['k']:inv[k].append(i)
# complete-ish: link to the seed only
done=set();C=[]
for i in sorted(range(N),key=lambda i:-A[i]['v']):
    if i in done or not A[i]['k']:continue
    c=[j for j in {j for k in A[i]['k'] for j in inv[k]} if j not in done and sim(A[i],A[j])>=.6]
    if len({A[j]['cid'] for j in c})>=2:
        C.append(sorted((A[j] for j in c),key=lambda a:a['date']));done|=set(c)
C=[c for c in C if max(a['v'] for a in c)>=3e5]
win=[c for c in C if max(c,key=lambda a:a['v']) is not c[0]]
print(len(C),'clusters; a later one leads in',len(win))
for c in sorted(C,key=lambda c:-max(a['v'] for a in c)):
    print('---','LATER' if c in win else 'FIRST')
    b=max(c,key=lambda a:a['v'])
    for a in sorted(c,key=lambda a:-a['v'])[:4]+([c[0]] if c[0] not in sorted(c,key=lambda a:-a['v'])[:4] else []):
        print(a['id'],a['date'][:10],'%9d'%a['v'],'x%.1f'%(a['v']/max(1,a['m'])),a['dur'],'like%.1f'%(100*a['l']/max(1,a['v'])),a['ch'][:22],'|',a['t'][:75])
print('#STAT')
from datetime import datetime as D
R=[]
for c in C:
    o=c[0]
    for a in c[1:]:
        if a['cid']==o['cid']:continue
        R.append(dict(o=o,a=a,win=a['v']>o['v'],days=(D.fromisoformat(a['date'][:19])-D.fromisoformat(o['date'][:19])).days,same=a['t'].lower()[:30]==o['t'].lower()[:30]))
n=len(R);print('copies',n,'won',sum(r['win'] for r in R))
def g(name,f):
    d=defaultdict(list)
    for r in R:d[f(r)].append(r['win'])
    print(name,{k:f'{sum(v)}/{len(v)}' for k,v in sorted(d.items(),key=str)})
g('original views',lambda r:'a <100k' if r['o']['v']<1e5 else 'b 100k-1M' if r['o']['v']<1e6 else 'c >1M')
g('delay',lambda r:'a 0-7d' if r['days']<=7 else 'b 8-21d' if r['days']<=21 else 'c >21d')
g('copy channel median vs orig',lambda r:'stronger' if r['a']['m']>r['o']['m'] else 'weaker')
g('length',lambda r:'shorter >5s' if r['a']['dur']<r['o']['dur']-5 else 'longer >5s' if r['a']['dur']>r['o']['dur']+5 else 'same')
g('copy >=1M',lambda r:r['a']['v']>=1e6)
W=[r for r in R if r['win']];print('winning copies ch:',Counter(r['a']['ch'] for r in W))
print('all copies of those ch:',Counter(r['a']['ch'] for r in R if r['a']['ch'] in {w['a']['ch'] for w in W}))
print('copy above own channel median: won',sum(r['a']['v']>r['a']['m'] for r in W),len(W),'lost',sum(r['a']['v']>r['a']['m'] for r in R if not r['win']),n-len(W))
