import json,gzip,os,urllib.request,urllib.parse,re,datetime as dt
from concurrent.futures import ThreadPoolExecutor as T
A='https://www.googleapis.com/youtube/v3/';K=os.environ['YOUTUBE_API_KEY']
def g(p,**q):
    q['key']=K
    for k in (0,1):
        try: return json.load(urllib.request.urlopen(A+p+'?'+urllib.parse.urlencode(q),timeout=25))
        except Exception as e: r={'err':str(e).replace(K,'')}
    return r
H=sorted({x[1] for x in json.load(gzip.open('docs/razbor-shorts/niche-84-2026-12-24.json.gz'))}|{'@BuiltFromScratch','@KUPIAnimasi','@Hutchwise3d','@ZukiFun','@Davee'})
def up(h):
    r=g('channels',part='contentDetails',forHandle=h)
    if not r.get('items'): return []
    p=r['items'][0]['contentDetails']['relatedPlaylists']['uploads'];o=[];t=None
    for _ in range(5):
        a=dict(part='contentDetails',playlistId=p,maxResults=50)
        if t:a['pageToken']=t
        x=g('playlistItems',**a);o+=[i['contentDetails']['videoId'] for i in x.get('items',[])];t=x.get('nextPageToken')
        if not t:break
    return o
with T(12) as t:I=list({v for l in t.map(up,H) for v in l})
since=(dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=150)).strftime('%Y-%m-%dT%H:%M:%SZ')
Q=['how a house becomes 3d animation','neighbor built house animation','how to build under your house','backyard build problem animation','why did he build this house','roof wall foundation 3d animation','he built a wall','treehouse OR tower OR bridge build animation']
def s(q): return [i['id']['videoId'] for i in g('search',part='id',q=q,type='video',videoDuration='short',maxResults=50,order='viewCount',publishedAfter=since).get('items',[])]
with T(8) as t:I=list(set(I)|{v for l in t.map(s,Q) for v in l})
def vd(b): return g('videos',part='snippet,statistics,contentDetails',id=','.join(b)).get('items',[])
with T(12) as t:V=[x for l in t.map(vd,[I[i:i+50] for i in range(0,len(I),50)]) for x in l]
O=[]
for v in V:
    m=re.match(r'PT(?:(\d+)M)?(?:(\d+)S)?$',v['contentDetails']['duration']);d=int(m[1] or 0)*60+int(m[2] or 0) if m else 999
    n=int(v['statistics'].get('viewCount',0))
    if n>=8e6 and d<=185:O.append((n,v['snippet']['publishedAt'][:10],d,v['snippet']['channelTitle'],v['id'],v['snippet']['title'][:95],v['snippet']['description'][:300]))
O.sort(reverse=True);json.dump(O,open(S,'w'),ensure_ascii=False) if (S:=os.environ['OUT']) else 0
print(len(I),'роликов; от 8 млн:',len(O))
for o in O:print(f'{o[0]/1e6:.1f}M {o[1]} {o[2]}с {o[3]} {o[4]} | {o[5]}')
