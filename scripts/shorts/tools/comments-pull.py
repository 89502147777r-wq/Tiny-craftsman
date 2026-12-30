import json,os,urllib.request as u,urllib.parse as p,concurrent.futures as cf
S=json.load(open('sel.json'))
def g(x,**q):
  q['key']=os.environ['YOUTUBE_API_KEY'];return json.load(u.urlopen('https://www.googleapis.com/youtube/v3/'+x+'?'+p.urlencode(q),timeout=25))
def f(a):
  try:
    r=g('commentThreads',part='snippet',videoId=a['id'],order='relevance',maxResults=100,textFormat='plainText')['items']
    o=[]
    for i in r:
      s=i['snippet']['topLevelComment']['snippet'];o.append(dict(t=s['textDisplay'],l=s['likeCount'],r=i['snippet']['totalReplyCount'],own=s.get('authorChannelId',{}).get('value')==a['cid']))
    return a['id'],o
  except Exception as e:return a['id'],repr(e)[:80]
with cf.ThreadPoolExecutor(4) as ex:D=dict(ex.map(f,S['H']+S['L']))
json.dump(D,open('comments.json','w'),ensure_ascii=False)
print({k:v for k,v in D.items() if isinstance(v,str)},sum(len(v) for v in D.values()))
