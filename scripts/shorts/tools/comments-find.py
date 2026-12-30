import json,os,urllib.request as u,urllib.parse as p,re,concurrent.futures as cf,sys,datetime as dt
def g(x,**q):
  q['key']=os.environ['YOUTUBE_API_KEY'];return json.load(u.urlopen('https://www.googleapis.com/youtube/v3/'+x+'?'+p.urlencode(q),timeout=25))
Q='''how to build a house 3d animation|what if you build a house|load bearing wall removed|house construction mistake animation|how a house becomes 3d|basement flooding animation explained|how to build a pool in your backyard animation|bunker build animation|how foundation works 3d animation|why buildings collapse animation|how bridges are built 3d|retaining wall failure animation|sinkhole house animation|how skyscrapers are built animation|tornado house 3d animation|earthquake building animation|animals in house animation how to stop|secret room build animation|cómo se construye una casa 3d animación|cómo se construye 3d|como construir animacion patio|как построить дом 3д анимация|घर कैसे बनाएं 3d animation|house engineering explained shorts|construction explained 3d shorts|what keeps a house from|tsunami proof house 3d|underground house animation|elevator how it works 3d animation|why are houses built like this|construction fails explained|brick wall building trick'''.split('|')
after=(dt.datetime.utcnow()-dt.timedelta(days=400)).strftime('%Y-%m-%dT00:00:00Z')
def f(q):
  try: return [(i['id']['videoId'],q) for i in g('search',part='id',type='video',q=q,order='viewCount',videoDuration='short',maxResults=50,publishedAfter=after)['items']]
  except Exception as e: print(q,repr(e)[:90],file=sys.stderr);return []
ids={}
with cf.ThreadPoolExecutor(6) as ex:
  for r in ex.map(f,Q):
    for a,b in r: ids.setdefault(a,b)
L=list(ids);out=[]
def vv(k): return g('videos',part='snippet,statistics,contentDetails',id=','.join(L[k:k+50]))['items']
with cf.ThreadPoolExecutor(6) as ex:
  for its in ex.map(vv,range(0,len(L),50)):
    for v in its:
      m=re.match(r'PT(?:(\d+)M)?(?:(\d+)S)?$',v['contentDetails']['duration'])
      if not m: continue
      d=int(m[1] or 0)*60+int(m[2] or 0);s=v['statistics'];w=int(s.get('viewCount',0))
      if w>=5e6 and 20<=d<=181: out.append(dict(id=v['id'],v=w,l=int(s.get('likeCount',0)),c=int(s.get('commentCount',-1)),d=d,date=v['snippet']['publishedAt'][:10],ch=v['snippet']['channelTitle'],t=v['snippet']['title'],q=ids[v['id']],desc=v['snippet']['description'][:300]))
out.sort(key=lambda x:-x['c']/x['v']);json.dump(out,open(sys.argv[1],'w'),ensure_ascii=False)
print(len(L),len(out))
for x in out: print(f"{x['id']} {x['v']/1e6:.1f}M c{x['c']} {x['c']/x['v']*1000:.2f}‰ {x['d']}s {x['ch'][:18]} | {x['t'][:75]}")
