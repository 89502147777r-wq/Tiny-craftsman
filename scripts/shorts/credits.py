# Who must be named under a film (CC BY only): python3 scripts/shorts/credits.py <film> — the models and textures its scene names, the sounds its mix names, looked up in CREDITS.md
import re,sys,glob,os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..');f=sys.argv[1];os.chdir(R)
code=''.join(open(p).read() for p in glob.glob(f'src/shorts/{f}/*.js')+glob.glob(f'scripts/shorts/{f}-mix.py'));rows=[l for l in open('CREDITS.md') if l.startswith('|') and '---' not in l];seen={}
models={m for m in re.findall(r"[a-z]+/[a-z0-9_-]+",code) if any(os.path.exists(f'assets/models/{m}{e}') for e in('.glb',))}|({'spade'} if 'spade:spade' in code else set())
sounds={re.sub(r'-(%d|\d+)$','',s) for s in re.findall(r"g\('([a-z_/%0-9-]+)'",code)}|{s[:-2] for s in re.findall(r"'([a-z_]+-0)'",code)}
for kind,names in(('модель',models),('звук',sounds)):
    for n in sorted(names):
        b=n.split('/')[-1];hit=[l for l in rows if re.search((r'models/'+re.escape(n)+r'\.glb') if kind=='модель' else (r'sounds/(shorts/)?`? ?—? ?(.*\b)?'+re.escape(b)+r'\b'),l)]
        if not hit:print('НЕТ В CREDITS:',kind,n);continue
        for l in hit:
            c=[x.strip() for x in l.strip().strip('|').split('|')]
            if 'CC BY' in l:seen[(c[1],c[2],c[-1])]=kind
for (t,a,u),k in sorted(seen.items(),key=lambda x:x[1][0]):print(f'{k}: "{t}" by {a} — {u}')
