# best and worst Shorts of the reference channels + their 3 full-size frames (YouTube Data API, YOUTUBE_API_KEY). Run in a folder that has f/ids.json (video ids, one per channel).
import os,json,re,subprocess,urllib.parse
from concurrent.futures import ThreadPoolExecutor as P
K=os.environ['YOUTUBE_API_KEY']
def api(p,**q):
  r=subprocess.run(['curl','-s','-m','25',f'https://www.googleapis.com/youtube/v3/{p}?'+urllib.parse.urlencode({**q,'key':K})],capture_output=True,text=True).stdout;return json.loads(r)
ids=json.load(open('f/ids.json'));six=api('videos',part='snippet,statistics,contentDetails',id=','.join(ids))['items']
ch={v['snippet']['channelId']:v['snippet']['channelTitle'] for v in six};A=[]
def sec(d): m=re.match(r'PT(?:(\d+)M)?(?:(\d+)S)?$',d);return int(m[1] or 0)*60+int(m[2] or 0) if m else 9999
for c,n in ch.items():
  up='UU'+c[2:];t='';V=[]
  while True:
    j=api('playlistItems',part='contentDetails',playlistId=up,maxResults=50,**({'pageToken':t} if t else {}));V+=[i['contentDetails']['videoId'] for i in j.get('items',[])];t=j.get('nextPageToken')
    if not t or len(V)>=200: break
  for k in range(0,len(V),50):
    for v in api('videos',part='snippet,statistics,contentDetails',id=','.join(V[k:k+50]))['items']:
      A.append(dict(ch=n,id=v['id'],t=v['snippet']['title'],d=sec(v['contentDetails']['duration']),v=int(v['statistics'].get('viewCount',0)),l=int(v['statistics'].get('likeCount',0)),c=int(v['statistics'].get('commentCount',0)),p=v['snippet']['publishedAt'][:10]))
json.dump(A,open('f/all.json','w'),ensure_ascii=False)
job=[]
for n in ch.values():
  S=sorted([a for a in A if a['ch']==n and a['d']<=180 and a['p']<'2026-12-12'],key=lambda a:-a['v']);print('\n##',n,len(S),'med views',S[len(S)//2]['v'] if S else 0)
  for tag,X in (('T',S[:7]),('B',S[-7:])):
    for a in X: print(tag,f"{a['v']/1e6:.2f}M {a['d']}s {100*a['l']/max(1,a['v']):.1f}% c{a['c']}",a['p'],a['t'][:75]);job+=[(tag,a['id'],k) for k in (1,2,3)]
def g(j): subprocess.run(['curl','-sfL','-m','20','-o',f'f/x_{j[0]}_{j[1]}_{j[2]}.jpg',f'https://i.ytimg.com/vi/{j[1]}/oar{j[2]}.jpg'])
list(P(12).map(g,job))
