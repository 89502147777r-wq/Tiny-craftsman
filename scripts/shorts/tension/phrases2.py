from phrases import *
V={r['k']:r['v'] for r in X}
Q={'сравнение':r"[^.!?]{0,50}(?:\blike (?:a|an|sugar|water)\b|\bas (?:much|hard|thick|wide|heavy) |словно|, как )[^.!?]{0,45}",'сосед':r"[^.!?]{0,40}(?:laugh|neighbou?r|yells|сосед)[^.!?]{0,40}",'смерть':r"[^.!?]{0,40}\b(?:kill|cancer|dead|die|bury|buries|freez|trapped|poison|soldier|crash)[^.!?]{0,30}",'победа-пауза':r"[^.!?]{0,40}(?:works great|perfect|finally|rock solid|Наконец|идеальн|отлично)[^.!?]{0,40}",'ответный срок':r"[^.!?]{0,30}(?:before (?:the|it|morning)|only \d|until (?:the|it))[^.!?]{0,40}"}
for n,p in Q.items():
    print('\n##',n)
    for k,x in sorted(T.items(),key=lambda a:-V[a[0]]):
        m=[a.strip() for a in re.findall(p,x,re.I)]
        if m:print(k,V[k],m[:4])
A=[r for r in X if r['v']>=1];B=[r for r in X if r['v']<1]
def c(n,f,g=lambda r:True):
    a=[r for r in A if g(r)];b=[r for r in B if g(r)];o=[r for r in O if g(r)];x,y,z=[sum(bool(f(r)) for r in q) for q in(a,b,o)]
    print(n,f'{x}/{len(a)} {y}/{len(b)} {z}/{len(o)} p={fis(x,len(a)-x,y,len(b)-y):.3f}')
print();h=lambda r:len(r['p'])>1
c('враг',lambda r:r['foe']);c('проверка',lambda r:r['test']);c('шутка',lambda r:r['end']=='Ш')
c('вторая беда до 15с',lambda r:r['p'][1][0]<=15,h);c('вторая беда до 20с',lambda r:r['p'][1][0]<=20,h)
c('последняя беда в посл. трети',lambda r:r['p'][-1][0]>=r['d']*.66,h);c('самая долгая беда во 2й половине',lambda r:max(r['p'],key=lambda q:q[1]-q[0])[0]>=r['d']/2,h)
c('пауза не длиннее 15с',lambda r:max(b[0]-a[1] for a,b in zip(r['p'],r['p'][1:]))<=15,h)
