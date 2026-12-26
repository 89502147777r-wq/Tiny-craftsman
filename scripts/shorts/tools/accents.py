import sys,json,numpy as np,soundfile as sf
d=sys.argv[1]
def words(j):
    o=json.load(open(j));
    if isinstance(o,dict): o=o.get('words') or [w for s in o.get('segments',[]) for w in s.get('words',[])]
    r=[]
    for w in o:
        if isinstance(w,dict): r.append((w.get('start',w.get('s')),w.get('end',w.get('e')),w.get('word',w.get('w',''))))
        elif len(w)>=3 and not isinstance(w[2],list): r.append(tuple(w[:3]))
        else:
            for q in w[-1]: r.append(tuple(q[:3]))
    return r
for n in ('AJ','AI','AH','pond'):
    x,sr=sf.read(f'{d}/{n}-b.wav'); x=x if x.ndim==1 else x.mean(1); v,_=sf.read(f'{d}/{n}-v.wav'); v=v if v.ndim==1 else v.mean(1)
    try: W=words(f'{d}/{n}.json')
    except Exception as e: W=[];print('words?',n,repr(e),open(f'{d}/{n}.json').read()[:160])
    h=int(sr*.05);m=len(x)//h;F=np.abs(np.fft.rfft(x[:m*h].reshape(m,h)*np.hanning(h),axis=1))**2;f=np.fft.rfftfreq(h,1/sr)
    db=lambda a:10*np.log10(a+1e-9);L=db(F.sum(1));lo=db(F[:,f<160].sum(1));hi=db(F[:,f>2500].sum(1));med=np.array([np.median(L[max(0,i-60):i+60]) for i in range(m)])
    e=db(np.array([(v[i*h:i*h+h]**2).sum() for i in range(m)]));be=db(np.array([(x[i*h:i*h+h]**2).sum() for i in range(m)]));a=e>np.percentile(e,60)
    ml,mh=np.median(lo),np.median(hi);ex=L-med;pk=[]
    for i in np.argsort(-ex):
        if ex[i]<7: break
        if all(abs(i-p)>14 for p in pk): pk.append(i)
    print(f'\n== {n} {m*.05:.0f}s voice-bg {np.median(e[a])-np.median(be[a]):.1f} dB; peaks>+7dB: {len(pk)} = {len(pk)/(m*.05)*10:.1f}/10s; bg spread p95-p5 {np.percentile(L,95)-np.percentile(L,5):.0f} dB; quiet(<-12): {(ex<-12).mean()*100:.0f}%')
    for p in sorted(pk):
        t=p*.05;print(f'{t:6.1f} +{ex[p]:.0f} low{lo[p]-ml:+.0f} high{hi[p]-mh:+.0f} | '+' '.join(str(w[2]).strip() for w in W if t-1<=w[0]<=t+.7))
