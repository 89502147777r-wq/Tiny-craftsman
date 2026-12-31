#!/usr/bin/env python3
"""Слежка за форматами 3D-роликов про стройку (YouTube Data API v3, переменная среды YOUTUBE_API_KEY).
  python3 -I scripts/format-radar.py [--no-search] [--dry]
Память — docs/radar/state.json (каналы-первые, известные каналы, о каких роликах уже сказано). Печатает:
  1. новые ролики каналов-первых и те, что перешли порог (1 млн или 3 середины канала при 200 тыс.+);
  2. новые каналы: за 45 дней не меньше 3 роликов, из них от 1 млн — 2 и больше, подписчиков до 500 тыс.;
  3. начала названий, которые за 14 дней повторили 3+ канала (ход пошёл в копии).
Квота в сутки: 100 ПОИСКОВ (отдельный лимит; здесь 8) и 10 000 единиц на всё остальное (здесь ~100). Сброс — полночь по Тихоокеанскому: 08:00 UTC зимой, 07:00 летом.
--no-search — без поиска, --dry — память не менять.
"""
import argparse, collections as C, datetime as dt, json, os, re, statistics as st, sys, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, 'docs/radar/state.json')
QUERIES = ['3d animation building construction', 'why would you build this 3d animation', 'they built this on purpose 3d', 'how to build your own 3d animation house',
           'engineering 3d animation shorts', 'architecture 3d animation shorts', 'house 3d animation problem solved', 'how it was built 3d animation']
EMPTY = set('how to do does did you a an the what if we i is are can could would why this that they it my your build make built'.split())
FAIL = []


def get(path, **q):
    q['key'] = os.environ['YOUTUBE_API_KEY']
    try:
        with urllib.request.urlopen('https://www.googleapis.com/youtube/v3/' + path + '?' + urllib.parse.urlencode(q), timeout=30) as r: return json.load(r)
    except urllib.error.HTTPError as e: FAIL.append(f'{path} HTTP {e.code}'); return {}
    except OSError as e: FAIL.append(f'{path} {type(e).__name__}'); return {}


def secs(iso):
    m = re.match(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', iso or '')
    d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return d * 86400 + h * 3600 + mi * 60 + s


def videos(ids):
    out = []
    for i in range(0, len(ids), 50):
        for v in get('videos', part='snippet,statistics,contentDetails', id=','.join(ids[i:i + 50])).get('items', []):
            n = v['snippet']; s = secs(v['contentDetails'].get('duration'))
            if 0 < s <= 180: out.append(dict(id=v['id'], s=s, v=int(v['statistics'].get('viewCount', 0)), at=n['publishedAt'], ch=n['channelTitle'], cid=n['channelId'], t=n['title']))
    return out


def uploads(cid, n):
    r = get('playlistItems', part='contentDetails', playlistId='UU' + cid[2:], maxResults=n)
    return videos([i['contentDetails']['videoId'] for i in r.get('items', [])])


def several(cids):
    with ThreadPoolExecutor(6) as t: return dict(zip(cids, t.map(lambda c: uploads(c, 30), cids)))


def age(v): return (NOW - dt.datetime.fromisoformat(v['at'].replace('Z', '+00:00'))).total_seconds() / 86400


def line(v): return f"{v['v'] / 1e6:.2f} млн, {age(v):.0f} дн, {v['s']} с | {v['ch']} | {v['t'][:90]} | https://youtube.com/shorts/{v['id']}"


NOW = dt.datetime.now(dt.timezone.utc)
ap = argparse.ArgumentParser(); ap.add_argument('--no-search', action='store_true'); ap.add_argument('--dry', action='store_true'); a = ap.parse_args()
S = json.load(open(STATE)); first = not S.get('last')
seen, hits, known = set(S['seen']), set(S['hits']), set(S['known'])
print(f"Радар {NOW:%Y-%m-%d %H:%M} UTC; прошлый запуск: {S.get('last') or 'не было'}")

print('\n## 1. Каналы-первые')
recent, checked = [], 0; U = several(list(S['watch']))
for cid, name in S['watch'].items():
    V = U[cid]
    if not V: print(f'- {name}: НЕ ПРОВЕРЕН'); continue
    checked += 1; med = st.median(v['v'] for v in V); recent += [v for v in V if age(v) <= 14]
    new = [v for v in V if v['id'] not in seen]
    up = [v for v in V if v['id'] not in hits and (v['v'] >= 1e6 or (v['v'] >= 2e5 and v['v'] >= 3 * med))]
    seen |= {v['id'] for v in V}; hits |= {v['id'] for v in up}
    print(f'- {name}: середина {med / 1e6:.2f} млн, новых {len(new)}, выстрелило {len(up)}')
    if first: continue
    for v in up: print('  ВЫСТРЕЛИЛ', line(v))
    for v in new:
        if v not in up: print('  новый', line(v))

if not a.no_search:
    print('\n## 2. Новые каналы')
    after = (NOW - dt.timedelta(days=14)).strftime('%Y-%m-%dT%H:%M:%SZ'); ids, done = set(), 0
    for q in QUERIES:
        r = get('search', part='id', q=q, type='video', order='viewCount', videoDuration='short', publishedAfter=after, maxResults=50, regionCode='US', relevanceLanguage='en')
        done += 'items' in r; ids |= {i['id']['videoId'] for i in r.get('items', [])}
    F = videos(sorted(ids)); recent += F; print(f'поисков прошло {done} из {len(QUERIES)}, роликов {len(F)}')
    best = C.Counter()
    for v in F: best[v['cid']] = max(best[v['cid']], v['v'])
    cand = [c for c, n in best.most_common() if c not in known and n >= 5e5][:40]; info = {}
    if cand:
        for c in get('channels', part='snippet,statistics', id=','.join(cand)).get('items', []): info[c['id']] = c
    n = 0; U = several([c for c in cand if c in info and int(info[c]['statistics'].get('subscriberCount', 0) or 0) <= 5e5])
    for cid in cand:
        c = info.get(cid)
        if not c: continue
        subs = int(c['statistics'].get('subscriberCount', 0) or 0)
        if subs > 5e5: known.add(cid); continue
        V = [v for v in U[cid] if age(v) <= 45]; big = sorted((v for v in V if v['v'] >= 1e6), key=lambda v: -v['v'])
        if len(V) >= 3 and len(big) >= 2:   # с одной удачей не запоминаем: проверим снова, когда подрастёт
            n += 1; known.add(cid); recent += [v for v in V if age(v) <= 14]
            print(f"- {c['snippet']['title']} ({cid}): от 1 млн {len(big)} из {len(V)} за 45 дней, подписчиков {subs}, канал создан {c['snippet']['publishedAt'][:10]}")
            for v in big[:4] + sorted(V, key=lambda v: v['v'])[:1]: print('   ', line(v))
    if not n: print('- нет')

    print('\n## 3. Что начали повторять (14 дней)')
    P = C.defaultdict(dict)
    for v in recent:
        w = re.findall(r"[a-z']+", re.sub(r'#\S+', '', v['t'].lower()))
        if len(w) >= 4 and set(w[:3]) - EMPTY: P[' '.join(w[:3])][v['id']] = v
    old = S['patterns']; m = 0
    for k, D in sorted(P.items(), key=lambda x: -len({v['cid'] for v in x[1].values()})):
        n = len({v['cid'] for v in D.values()})
        if n < 3 or n < 1.5 * old.get(k, 0): continue
        m += 1; old[k] = n; L = sorted(D.values(), key=lambda v: v['at'])
        print(f"- «{k} …»: каналов {n}, роликов {len(L)}, от 1 млн {sum(v['v'] >= 1e6 for v in L)}; первый в выборке: {line(L[0])}; лучший: {line(max(L, key=lambda v: v['v']))}")
    if not m: print('- нет')

bad = checked < len(S['watch']) or bool(FAIL)
print('\nИТОГ:', 'ЕСТЬ ПРОПУСКИ — ' + '; '.join(f'{k} ×{n}' for k, n in C.Counter(FAIL).items()) if bad else 'проверено всё')
if not a.dry:
    S.update(last=NOW.strftime('%Y-%m-%dT%H:%MZ'), seen=sorted(seen), hits=sorted(hits), known=sorted(known))
    json.dump(S, open(STATE, 'w'), ensure_ascii=False, indent=0)
sys.exit(2 if checked == 0 else 0)
