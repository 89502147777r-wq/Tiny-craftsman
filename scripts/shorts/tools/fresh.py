import json,gzip,os,urllib.request,urllib.parse,re,datetime as dt
from concurrent.futures import ThreadPoolExecutor as T
A='https://www.googleapis.com/youtube/v3/';K=os.environ['YOUTUBE_API_KEY']
def g(p,**q):
    q['key']=K
    try: return json.load(urllib.request.urlopen(A+p+'?'+urllib.parse.urlencode(q),timeout=25))
    except Exception as e: return {'err':str(e).replace(K,'')}
H=sorted({x[1] for x in json.load(gzip.open('docs/razbor-shorts/niche-84-2026-12-24.json.gz'))})
def up(h):
    r=g('channels',part='contentDetails,statistics',forHandle=h)
    if not r.get('items'): return h,None,[],r.get('err')
    c=r['items'][0];p=g('playlistItems',part='contentDetails',playlistId=c['contentDetails']['relatedPlaylists']['uploads'],maxResults=50)
    return h,int(c['statistics'].get('subscriberCount',0)),[i['contentDetails']['videoId'] for i in p.get('items',[])],p.get('err')
with T(8) as t:R=list(t.map(up,H))
print('каналов',len(R),'без данных',[(r[0],r[3]) for r in R if not r[2]][:8])
sub={};ids=[]
for h,s,v,_ in R:
    for i in v: sub[i]=(h,s);ids.append(i)
def vd(b): return g('videos',part='snippet,statistics,contentDetails',id=','.join(b)).get('items',[])
with T(8) as t:V=[x for l in t.map(vd,[ids[i:i+50] for i in range(0,len(ids),50)]) for x in l]
now=dt.datetime.now(dt.timezone.utc);O=[]
for v in V:
    p=dt.datetime.fromisoformat(v['snippet']['publishedAt'].replace('Z','+00:00'));a=(now-p).total_seconds()/86400
    m=re.match(r'PT(?:(\d+)M)?(?:(\d+)S)?',v['contentDetails']['duration']);d=int(m[1] or 0)*60+int(m[2] or 0) if m else 0
    if d<=180 and a<=30: O.append(dict(id=v['id'],h=sub[v['id']][0],s=sub[v['id']][1],a=round(a,1),d=d,v=int(v['statistics'].get('viewCount',0)),l=int(v['statistics'].get('likeCount',0)),t=v['snippet']['title']))
json.dump(O,open('/tmp/fresh.json','w'),ensure_ascii=False)
O.sort(key=lambda x:-x['v']);print('роликов за 30 дней',len(O),'миллионников',sum(x['v']>=1e6 for x in O))
for x in O[:70]:print(f"{x['v']/1e6:.2f}M {x['a']}д {x['d']}с {x['h']} ({x['s']//1000}k) {x['id']} | {x['t'][:85]}")
