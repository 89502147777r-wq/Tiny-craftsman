#!/usr/bin/env python3
"""Which words in a title go with hits: the niche's Shorts, compared inside each channel (docs/nazvaniya.md).
  S=<scratchpad> python3 -I scripts/shorts/titles.py      # from the repo root; YOUTUBE_API_KEY in the environment; ~75 units of the free quota
«внутри: лучше 23/30» = in 23 of 30 channels the titles with the feature have the higher median. «топ20» = share among the channel's best fifth.
"""
import json,gzip,os,urllib.parse,urllib.request
from concurrent.futures import ThreadPoolExecutor as P
def get(p,**q):
    q['key']=os.environ['YOUTUBE_API_KEY'];return json.load(urllib.request.urlopen('https://www.googleapis.com/youtube/v3/'+p+'?'+urllib.parse.urlencode(q),timeout=40))
n=json.load(gzip.open('docs/razbor-shorts/niche-84-2026-12-24.json.gz'));H={r[0]:r for r in n};I=list(H);o=[]
def f(i): return get('videos',part='snippet,statistics,contentDetails',id=','.join(I[i:i+50]))['items']
for its in P(6).map(f,range(0,len(I),50)):
    for it in its:
        s=it['snippet'];o.append(dict(id=it['id'],ch=H[it['id']][1],date=s['publishedAt'][:10],v=int(it['statistics'].get('viewCount',0)),t=s['title'],d=s['description'],tags=s.get('tags',[]),lang=s.get('defaultAudioLanguage') or s.get('defaultLanguage'),dur=it['contentDetails'].get('duration')))
json.dump(o,open(os.environ['S']+'/all.json','w'),ensure_ascii=False);print('fetched',len(o))

import json,re,os,statistics as st
from collections import defaultdict
A=json.load(open(os.environ['S']+'/all.json'));A=[a for a in A if a['date']<='2026-12-19' and a['t'].isascii() | bool(re.search(r'[a-zA-Z]{3}',a['t']))]
C=defaultdict(list)
for a in A: C[a['ch']].append(a)
B=[]
for c,l in C.items():
    if len(l)<8: continue
    m=st.median(x['v'] for x in l); q=sorted(x['v'] for x in l)[int(len(l)*.8)]
    for x in l: x['r']=x['v']/max(m,1); x['top']=x['v']>=q; B.append(x)
print('videos',len(B),'channels',len({x['ch'] for x in B}),'top base',round(sum(x['top'] for x in B)/len(B),3),'mln',round(sum(x['v']>=1e6 for x in B)/len(B),3))
T=lambda p,f=re.I:(lambda x:bool(re.search(p,re.sub(r'#\w+','',x['t']),f)))
W=lambda x:len(re.sub(r'#\w+','',x['t']).split())
F={'How X becomes/turns':T(r'^how .*(become|turn)s?\b'),'How to':T(r'^how to\b'),'How do/does/can/did':T(r'^how (do|does|can|did|are|is|would)\b'),'Why':T(r'^why\b'),'Why do/does (animal/thing)':T(r'^why (do|does|are|is|did)\b'),'What if/happens':T(r'^what (if|happens|would)'),'Can/Could you':T(r'^(can|could)\b'),'He/She/They/This man':T(r'^(he|she|they|his|this (man|guy|woman|farmer|dad))\b'),'I ...':T(r'^i\b'),'The ...':T(r'^the\b'),'This/These':T(r'^(this|these)\b'),'question mark':T(r'\?'),'number/digit':T(r'\d'),'your/you':T(r'\byou(r)?\b'),'backyard/yard':T(r'\byard|backyard'),'house/home/basement':T(r'\b(house|home|basement|roof|wall)\b'),'negative not/never/cant/dont/wont/no':T(r"\b(not|never|can.?t|don.?t|won.?t|doesn.?t|no|nobody|without|refus\w+)\b"),'without':T(r'\bwithout\b'),'proof/impossible to':T(r'proof\b|impossible|unstoppable'),'secret/hidden/hide':T(r'\b(secret|hidden|hide|invisible|disappear\w*)\b'),'superlative -est/most':T(r'\b(\w+est|most)\b'),'actually/really':T(r'\b(actually|really)\b'),'own':T(r'\bown\b'),'danger/kill/deadly':T(r'\b(kill\w*|dead\w*|die\w*|danger\w*|surviv\w*|trap\w*|destroy\w*|collaps\w*)\b'),'stop/keep out':T(r'\b(stop|keep|protect|prevent|get rid)\b'),'before/until/after/then':T(r'\b(before|until|after|then|instead)\b'),'but/and then':T(r'\bbut\b'),'time/money':T(r'\$|\b(days?|hours?|years?|night|minutes?)\b'),'emoji':lambda x:bool(re.search(r'[\U0001F300-\U0001FAFF]',x['t'])),'CAPS word':T(r'\b[A-Z]{4,}\b',0),'hashtag in title':lambda x:'#' in x['t'],'ends ..':T(r'\.\.+\s*$'),'<=5 words':lambda x:W(x)<=5,'6-8 words':lambda x:6<=W(x)<=8,'9-11 words':lambda x:9<=W(x)<=11,'12+ words':lambda x:W(x)>=12}
D={'desc empty':lambda x:not x['d'].strip(),'desc only hashtags':lambda x:x['d'].strip()and not re.sub(r'#\S+','',x['d']).strip(),'desc text no hashtags':lambda x:len(x['d'])>40 and '#' not in x['d'],'desc text+hashtags':lambda x:'#' in x['d'] and len(re.sub(r'#\S+','',x['d']).strip())>40,'desc 1st sentence ?':lambda x:bool(re.match(r'[^.!\n]*\?',x['d'])),'desc starts You/He story':lambda x:bool(re.match(r'(you|he|she|a man|one|they)\b',x['d'],re.I)),'desc >300 chars':lambda x:len(x['d'])>300,'desc 40-300':lambda x:40<=len(x['d'])<=300,'tags field used':lambda x:len(x['tags'])>0,'tags 10+':lambda x:len(x['tags'])>=10}
def row(k,f):
    y=[x for x in B if f(x)]
    if len(y)<20: print(f'{k:36} n={len(y)}');return
    # within channel: channels with >=3 with and >=3 without; compare share of top20
    w=l=0;d=[];N=0
    for c in {x['ch'] for x in y}:
        a=[x for x in B if x['ch']==c];p=[x for x in a if f(x)];q=[x for x in a if not f(x)]
        if len(p)<4 or len(q)<4: continue
        N+=1;mp=st.median(x['v'] for x in p);mq=st.median(x['v'] for x in q);w+=mp>mq;l+=mp<mq
        n=len(p);d.append((sum(x['top'] for x in p)/len(p)-sum(x['top'] for x in q)/len(q),min(len(p),len(q))))
    s=sum(a*b for a,b in d)/max(1,sum(b for _,b in d))
    print(f"{k:36} n={len(y):5} ch={len({x['ch'] for x in y}):3} mln={sum(x['v']>=1e6 for x in y)/len(y):.0%} top20={sum(x['top'] for x in y)/len(y):.0%} | внутри: лучше {w}/{w+l}, разница топ20 {s:+.0%}")
for k,f in F.items(): row(k,f)
print();[row(k,f) for k,f in D.items()]
