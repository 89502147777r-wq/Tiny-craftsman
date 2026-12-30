# Последние 100 загрузок каналов ниши (1 единица квоты за страницу); порядок — docs/ideas/formaty.md
import json,glob,re,collections as C,datetime as dt,importlib.util as iu,statistics as st
from concurrent.futures import ThreadPoolExecutor as T
S=__import__('os').environ['SCAN_DIR'].rstrip('/')+'/'  # папка с собранными списками каналов
sp=iu.spec_from_file_location('p','/home/user/Tiny-craftsman/scripts/yt-pairs-scan.py');p=iu.module_from_spec(sp);sp.loader.exec_module(p)
K=re.compile(r'build|built|house|home|bridge|wall|tunnel|construct|concrete|brick|roof|pool|yard|engineer|crane|tree ?house|castle|bunker|tower|dam\b|road|basement|room',re.I)
c=C.defaultdict(list)
for v in json.load(open(S+'fresh.json')): c[v['cid']].append((v['v'],v['t']))
d=json.load(open(S+'str/d.json'))
for v in d['found']: c[v['cid']].append((v['v'],v['t']))
for f in glob.glob(S+'mm/*.json')+glob.glob(S+'ref/ni/e*.json')+[S+'cof.json']:
    for v in json.load(open(f)):
        if 'channelId' in v: c[v['channelId']].append((v['views'],v['title']))
def ok(L):
    k=[x for x in L if K.search(x[1]) and not re.search(r'[\u0370-\u1fff\u3040-\ud7ff]',x[1])];return k and (len(k)>=2 or max(k)[0]>=5e5)
ch=sorted([k for k,L in c.items() if ok(L)],key=lambda k:-max(c[k])[0])[:330];print('каналов взято',len(ch))
now=dt.date.today()
def go(cid):
    try:
        got,tok=[],None
        while len(got)<100:
            r=p.get('playlistItems',part='contentDetails',playlistId='UU'+cid[2:],maxResults=50,**({'pageToken':tok} if tok else {}));got+=[i['contentDetails']['videoId'] for i in r.get('items',[])];tok=r.get('nextPageToken')
            if not tok:break
        vs=[v for v in p.videos(got) if (now-dt.date.fromisoformat(v['date'])).days>=6]
        if len(vs)<8:return []
        m=max(1,st.median(v['v'] for v in vs))
        for v in vs:v['r']=round(v['v']/m,2);v['med']=m;v.pop('desc')if 0 else None
        return vs
    except Exception as e:return []
with T(8) as t:R=[v for L in t.map(go,ch) for v in L]
su={}
for i in range(0,len(ch),50):
    for x in p.get('channels',part='statistics',id=','.join(ch[i:i+50])).get('items',[]):su[x['id']]=int(x['statistics'].get('subscriberCount',0)or 0)
for v in R:v['subs']=su.get(v['cid'],0)
json.dump(R,open(S+'fmt/up.json','w'),ensure_ascii=False);print('роликов',len(R),'каналов',len({v['cid'] for v in R}))
