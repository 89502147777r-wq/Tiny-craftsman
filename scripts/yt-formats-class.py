# Раскладка загрузок по форматам (по словам названия)
import json,re,collections as C,statistics as st
S=__import__('os').environ['SCAN_DIR'].rstrip('/')+'/fmt/'
R=json.load(open(S+'up.json'))
F=[('A превращение: how X becomes Y',r'\b(becomes?|turns? (in)?to|turned (in)?to|transforms?|into a)\b|se convierte|se transforma'),
('B говорящие предметы',r'talking|\bi am (a|the)\b|\bi\'m (a|the)\b|speaks|says the'),
('C верно/неверно, что лучше',r'\bvs\.?\b|versus|wrong|correct|right way|mistake|never |don\'t|stop '),
('D испытание, выдержит ли',r'\btest|surviv|strongest|unbreakable|indestructible|can (a|you|this|it|the)\b.*(hold|stop|break|stand)|proof\b'),
('E уровни, цены, размеры',r'level|\$|cheap|expensive|\d+ (years|floors)|evolution|from \d'),
('F угадай, выбери',r'guess|which (one|of|is|will|would|house|bridge)|can you (find|spot|guess)|quiz|spot the|choose|would you'),
('G что если',r'^what if|what would happen|imagine|que pasar'),
('H почему',r'^why|the reason|^por ?qu'),
('I как построено, как работает',r'^how .*(built|build|made|work|construct|install)|^how (do|does|did|are|is|engineers|they|ancient)|inside|explained|c[oó]mo'),
('J хитрости, приёмы',r'trick|hack|genius|clever|smart|tips?\b|technique|easy way|secret'),
('K чистый процесс',r'process|satisfying|timelapse|restor|step by step|cleaning|renovat|install(ing|ation)'),
('L реакция, живая съёмка',r'react|fail|caught|insane|unbelievable|when the|be like|workers?\b'),
('M история: он/ты сделал',r'^(he|she|they|you|i|this (man|guy|boy|kid)|a (man|boy|guy)|my|the king|parents|dad|mom)\b')]
def f(v):
    t=re.sub(r'#\S+','',v['t'].lower()).strip()
    return next((n for n,r in F if re.search(r,t)),None)
for v in R:v['f']=f(v)
if __name__=='__main__':
    X=[v for v in R if v['date']>='2026-09-01']
    base=sum(v['v']>=1e6 for v in X)/len(X);print('с сентября',len(X),'от 1 млн',f'{base:.1%}')
    def share(L):return f"{sum(v['v']>=1e6 for v in L)/max(1,len(L)):5.1%}"
    for n,_ in F:
        L=[v for v in X if v['f']==n];s=[v for v in L if v['subs']<1e5]
        mo=' '.join(f"{m[5:]}:{share([v for v in L if v['date'][:7]==m])}({sum(v['date'][:7]==m for v in L)})" for m in('2026-09','2026-10','2026-11','2026-12'))
        up=C.defaultdict(list);[up[v['cid']].append(v['r']) for v in L];ch=[st.median(x) for x in up.values() if len(x)>=3]
        print(f"{n:<34} n {len(L):>5} каналов {len(up):>3} ≥1млн {share(L)} | r≥3 {sum(v['r']>=3 for v in L)/max(1,len(L)):4.0%} r≤.3 {sum(v['r']<=.3 for v in L)/max(1,len(L)):4.0%} | выше середины у {sum(c>1 for c in ch)}/{len(ch)} | {mo}")
    print('по месяцам все',{m:share([v for v in X if v['date'][:7]==m]) for m in('2026-09','2026-10','2026-11','2026-12')})
    for n,_ in F:
        L=[v for v in X if v['f']==n];print('\n#',n);q=C.Counter();k=0
        for v in sorted(L,key=lambda v:-v['v']):
            if q[v['cid']]: continue
            q[v['cid']]+=1;k+=1;print('  +',round(v['v']/1e6,1),v['subs'],v['s'],v['date'][5:],v['ch'][:16],'|',v['t'][:70],v['id'])
            if k==6:break
