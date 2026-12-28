#!/usr/bin/env python3
"""Real Shorts only: is a video vertical, and its own views and date (no key, no quota). niche-scan.py prints every link as /shorts/, horizontal ones too.

  python3 -I scripts/shorts/vertical.py <video id> ...        shape, channel, title, views, date
  python3 -I scripts/shorts/vertical.py @channel ...          the channel's Shorts tab, by views
"""
import re,sys
from concurrent.futures import ThreadPoolExecutor as T
import urllib.request,urllib.parse,json
def get(u):
    r=urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Accept-Language':'en'})
    s=urllib.request.urlopen(r,timeout=20).read().decode('utf8','ignore')
    return re.sub(r'\\x([0-9a-fA-F]{2})',lambda m:chr(int(m[1],16)),s)
def num(t):
    m=re.match(r'([\d.,]+)\s*([KMB]?)',t); return float(m[1].replace(',',''))*{'':1,'K':1e3,'M':1e6,'B':1e9}[m[2]] if m else 0
def one(i):
    try:
        d=json.loads(get('https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/shorts/'+i));a=d['author_name']
        s=get('https://www.youtube.com/shorts/'+i)
        b=re.findall(r'"channel":\{"simpleText":"([^"]*)"\},"views":\{"simpleText":"([^"]*)"\},"publishDate":\{"simpleText":"([^"]*)"',s)
        v=[x for x in b if x[0]==a]
        return f"V {i} | {'верт' if d['height']>d['width'] else 'ГОРИЗ'} | {a} | {d['title'][:70]} | {v[0][1:] if v else '?'}"
    except Exception as e: return f'V {i} ERR {e}'
def lst(u):
    try:
        s=get(u); L=[]
        for m in re.finditer(r'"accessibilityText":"((?:[^"\\]|\\.)*?), ([\d.,]+ ?(?:thousand|million|billion|K|M)?) views - play Short"',s):
            t=m[2].replace(' thousand','K').replace(' million','M').replace(' billion','B'); k=re.search(r'"videoId":"([\w-]{11})"',s[m.end():m.end()+3000]); L.append((num(t),m[1][:75],k[1] if k else '?'))
        return u,sorted(set(L),reverse=True)
    except Exception as e: return u,[(0,str(e),'')]

a=sys.argv[1:]
with T(5) as e:
    for x in e.map(one,[i for i in a if i[0]!='@']): print(x)
    for u,L in e.map(lst,['https://www.youtube.com/'+c+'/shorts' for c in a if c[0]=='@']):
        print('==',u,len(L))
        for x in L[:12]: print('  ',int(x[0]),'|',x[1],'|',x[2])
