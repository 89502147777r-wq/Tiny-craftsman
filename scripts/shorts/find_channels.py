# Look for channels like ours: 16 searches (1600 API units) -> c.json with their numbers
import os,json,re,urllib.request,urllib.parse
from concurrent.futures import ThreadPoolExecutor as P
K=os.environ['YOUTUBE_API_KEY']
def g(p,**q):
  q['key']=K
  try:return json.load(urllib.request.urlopen('https://www.googleapis.com/youtube/v3/'+p+'?'+urllib.parse.urlencode(q),timeout=25))
  except urllib.error.HTTPError as e:return {'items':[],'err':e.read()[:200].decode()}
Q=[('ru',x) for x in ['3d анимация как сделать из самоделки инженерия shorts','что будет если 3d анимация shorts','как это устроено 3d анимация shorts','как выжить 3d анимация shorts','почему 3d анимация объяснение shorts','мультсериал инженерия shorts 3d','как построить дом 3d анимация shorts']]+[('en',x) for x in ['3d animation what if you built shorts','how to turn into 3d animation engineering shorts','3d animated story how it works shorts','blender 3d character explains shorts','3d animation survival build shelter shorts','why is it built this way 3d animation shorts','what if 3d animation explained shorts','tiny character builds house 3d animation shorts','3d animation engineering upgrade every problem shorts']]
def s(a):
  r=g('search',part='snippet',type='video',videoDuration='short',order='viewCount',publishedAfter='2026-09-15T00:00:00Z',maxResults=50,relevanceLanguage=a[0],q=a[1]);return a,r
C={};
for a,r in P(6).map(s,Q):
  if r.get('err'):print(a,r['err'])
  for i in r['items']:
    c=i['snippet']['channelId'];C.setdefault(c,dict(n=i['snippet']['channelTitle'],h=0,l=set(),ex=[]));C[c]['h']+=1;C[c]['l'].add(a[0]);C[c]['ex'].append((i['id']['videoId'],i['snippet']['title'][:70]))
ids=list(C)
for k in range(0,len(ids),50):
  for x in g('channels',part='statistics,snippet',id=','.join(ids[k:k+50]))['items']:
    s_=x['statistics'];C[x['id']].update(sub=int(s_.get('subscriberCount',0)),v=int(s_['viewCount']),nv=int(s_['videoCount']),cr=x['snippet']['publishedAt'][:10],u=x['snippet'].get('customUrl'))
for c in C.values():c['l']=list(c['l'])
json.dump(C,open('c.json','w'),ensure_ascii=False)
print(len(C))
for i,c in sorted(C.items(),key=lambda z:-z[1].get('v',0)/max(1,z[1].get('nv',1))):
  if c.get('nv',0)>=8 and c.get('nv',0)<700 and c['v']/c['nv']>50000:print(f"{c['v']/c['nv']/1e6:.2f}M/vid n{c['nv']} {c['cr']} {c['u']} {c['n'][:22]} | {c['h']} | {c['ex'][0][1]}")
