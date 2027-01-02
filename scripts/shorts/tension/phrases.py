import re,json,sys
sys.path.insert(0,'.')
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()):
    from calc import X,O,fis
D='/root/.claude/projects/-home-user-Tiny-craftsman/658fdae4-4283-57bf-b367-952dd0f9ebc8/tool-results/'
rd=lambda f:open(D+f).read().replace('\\\\n','\n').replace('\\n','\n').replace('\\"','"')
s=rd('mcp-claude-code-remote-list_events-jylaaeorqjto.txt');t=rd('toolu_01SmTFboGuSxAmCHTUjJV4F4.txt');T={}
for k in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
    m=[x.split('"}')[0].split('", "')[0] for x in re.findall(r'(?:^|[\n"])'+k+r':? (\[0\][^\n]*)',s)]
    if m:T[k]=re.sub(r'\[\d+\] ?','',max(m,key=len))
for k in('AC','AD','AG'):
    m=max(re.findall(r'## '+k+r' list[^\n]*\n((?:\d[^\n]*\n?)+)',t),key=len);T[k]=re.sub(r'(?m)^[\d.]+ ','',m).replace('\n',' ')
S='/tmp/claude-0/s/036227792793/scratchpad/'
six=re.split(r'(?m)^\S*?(\d)\.wav.*\n',open(S+'six/t.txt').read())
g={six[i]:re.sub(r'(?m)^[\d.]+-[\d.]+ +','',six[i+1]).replace('\n',' ') for i in range(1,len(six)-1,2)}
for n,x in g.items():
    k='AW' if 'tower crush' in x else 'AV' if 'under the sea' in x else 'AU' if 'Eiffel' in x else 'AZ' if 'Pisa' in x else 'AY' if 'switchbacks' in x else 'AX';T[k]=x
T['BA']=re.sub(r'(?m)^[\d.]+-[\d.]+ +','',open(S+'pr/t.txt').read()).replace('\n',' ')
for k,i in(('BE',4),('BG',2)):T[k]=''.join(w[2] for w in json.load(open(S+f'v4/{i}.json')))
U={}
for r in O:
    d=json.load(open(f"/home/user/Tiny-craftsman/src/shorts/{r['k']}/voice.json"));U[r['k']]=' '.join(w[2] for w in d['words'])
if __name__=='__main__':
    print({k:len(v.split()) for k,v in T.items()})
    V={r['k']:r['v'] for r in X}
    st=[T[k] for k in T if V[k]>=1];we=[T[k] for k in T if V[k]<1];ou=list(U.values())
    print('сильные',len(st),[k for k in T if V[k]>=1],'слабые',len(we),[k for k in T if V[k]<1])
    P={'обещание с подвохом technically/theoretically/in theory':r'technically|theoretically|in theory',
    '«но/только/правда» поворот':r'\b(but|except|only problem|only catch|downside)\b|(^|[.!?,] )(Но|Только|Правда|но)\b',
    'работает отлично, пока':r'works great|until (the|leaves|a)\b',
    'причина «поэтому/so you»':r'\bso,? (you|he|they|it|the)\b|[Пп]оэтому|[Тт]огда',
    'скачок времени':r'\b(by (morning|noon|midnight|sunset|dinner|lunch|evening|saturday|sunday)|next (morning|day|night)|overnight|that night|that evening|within (an hour|days)|(a|one|three|two|four|seven|ten) (week|weeks|months?|days|minutes|hour|hours) (later|on)|then one morning|at (midnight|midday|sunrise)|days later|all night|in (two|three) (weeks|days)|tomorrow)\b|[Зз]имой|[Уу]тром|[Нн]очью|через \d+|[Чч]ерез несколько|следующее утро|первую же ночь',
    'имя вещи «это …/this is a»':r'\b(this is|that\'s|that is|called) (a|an|the)? ?[\w-]+( [\w-]+)?[.,]|[Ээ]то [\w-]+[.,]',
    '«видишь ли / you see / here\'s the trick»':r'you see|here\'s the trick|the trick\b|hidden trap|в этом и фокус',
    'вопрос зрителю':r'\?','сравнение «как …»':r'\b(like (a|an|sugar|water)|as (much|hard|thick|wide|weigh|heavy) )|, как |словно',
    'сейчас всё хорошо «Now …»':r'(^|[.!?] )(Now|Теперь)\b',
    'опасность телу/смерть':r'\b(kill|cancer|dead|die|bury|buries|freez|trapped|poison|burglar|soldier|suffocat|crash)',
    'число с мерой':r'\d|\b(ten|twenty|thirty|hundred|thousand|million|sixty|half a)\b',
    'чужой смеётся/злится':r'laugh|neighbor|neighbour|yells|сосед',
    'поздравляю':r'congrat|здравля','вот почему/that\'s why':r'that\'s why|вот почему','Легко!/Easy!':r'\beasy!'}
    for n,p in P.items():
        f=lambda G:(sum(bool(re.search(p,x,re.I if 'Но|' not in p else 0)) for x in G),sum(len(re.findall(p,x,re.I if 'Но|' not in p else 0)) for x in G)/sum(len(x.split()) for x in G)*220)
        if 'Но|' in p:p=p.replace('but','[Bb]ut').replace('except','[Ee]xcept').replace('only ','[Oo]nly ').replace('downside','[Dd]ownside')
        a,b,c=f(st),f(we),f(ou);print(f'{n[:52]:52} {a[0]}/{len(st)} {b[0]}/{len(we)} {c[0]}/{len(ou)} | на ролик {a[1]:.1f} {b[1]:.1f} {c[1]:.1f} | p сил/слаб {fis(a[0],len(st)-a[0],b[0],len(we)-b[0]):.2f}')
    for nm,G in(('сильные',[(k,T[k]) for k in T if V[k]>=1]),('слабые',[(k,T[k]) for k in T if V[k]<1])):
        for lab,p in(('время',P['скачок времени']),('фокус',P['«видишь ли / you see / here\'s the trick»']),('вопросы',r'[^.!?]{3,90}\?')):
            print(nm,lab,[(k,m.group(0).strip()[:70]) for k,x in G for m in re.finditer(p,x,re.I)][:60])
