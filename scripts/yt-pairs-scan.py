#!/usr/bin/env python3
"""Strong against weak Shorts inside the same channels (YouTube Data API v3, env YOUTUBE_API_KEY).
  python3 -I scripts/yt-pairs-scan.py queries.txt out.json [--days 365] [--channels 60] [--uploads 100]
queries.txt: «group<TAB>query» per line. 1) search each query (own limit: 100 searches a day), 2) the channels that came up most (English titles, by views),
3) their latest uploads (1-3 units a channel): <= 180 s, 7+ days old. Every video gets r = views / the median of its channel's Shorts here.
out.json: {"found": [...search hits...], "uploads": [...]}.
"""
import argparse, collections, datetime as dt, json, os, re, statistics as st, sys, urllib.parse, urllib.request

API = 'https://www.googleapis.com/youtube/v3/'


def get(path, **q):
    q['key'] = os.environ['YOUTUBE_API_KEY']
    try:
        with urllib.request.urlopen(API + path + '?' + urllib.parse.urlencode(q), timeout=30) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        print('HTTP', e.code, path, file=sys.stderr); return {}


def secs(iso):
    m = re.match(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', iso or '')
    d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return d * 86400 + h * 3600 + mi * 60 + s


def videos(ids):
    out = []
    for i in range(0, len(ids), 50):
        for v in get('videos', part='snippet,statistics,contentDetails', id=','.join(ids[i:i + 50])).get('items', []):
            n, c = v['snippet'], v['statistics']
            out.append(dict(id=v['id'], s=secs(v['contentDetails'].get('duration')), v=int(c.get('viewCount', 0)), l=int(c.get('likeCount', 0)), c=int(c.get('commentCount', 0)),
                            date=n['publishedAt'][:10], ch=n['channelTitle'], cid=n['channelId'], lang=n.get('defaultAudioLanguage', ''), t=n['title'], desc=n['description'][:1500]))
    return [v for v in out if 0 < v['s'] <= 180]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('queries'); ap.add_argument('out')
    ap.add_argument('--days', type=int, default=365); ap.add_argument('--channels', type=int, default=60); ap.add_argument('--uploads', type=int, default=100)
    a = ap.parse_args(); now = dt.datetime.now(dt.timezone.utc)
    after = (now - dt.timedelta(days=a.days)).strftime('%Y-%m-%dT%H:%M:%SZ')
    ids = {}
    for line in open(a.queries):
        if '\t' not in line: continue
        g, q = line.rstrip('\n').split('\t')
        for it in get('search', part='id', q=q, type='video', order='viewCount', videoDuration='short', publishedAfter=after, maxResults=50, regionCode='US', relevanceLanguage='en').get('items', []):
            ids.setdefault(it['id']['videoId'], (g, q))
    found = videos(list(ids))
    for v in found: v['g'], v['q'] = ids[v['id']]
    en = [v for v in found if (v['lang'] or 'en')[:2] == 'en' and not re.search(r'[\u0370-\u1fff\u3040-\ud7ff]', v['t'])]
    n, top = collections.Counter(v['cid'] for v in en), collections.Counter()
    for v in en: top[v['cid']] = max(top[v['cid']], v['v'])
    chs = sorted(n, key=lambda c: (-n[c], -top[c]))[:a.channels]
    subs = {}
    for i in range(0, len(chs), 50):
        for c in get('channels', part='statistics', id=','.join(chs[i:i + 50])).get('items', []): subs[c['id']] = int(c['statistics'].get('subscriberCount', 0) or 0)
    ups = []
    for cid in chs:
        got, tok = [], None
        while len(got) < a.uploads:
            r = get('playlistItems', part='contentDetails', playlistId='UU' + cid[2:], maxResults=50, **({'pageToken': tok} if tok else {}))
            got += [i['contentDetails']['videoId'] for i in r.get('items', [])]; tok = r.get('nextPageToken')
            if not tok: break
        vs = [v for v in videos(got) if (now.date() - dt.date.fromisoformat(v['date'])).days >= 7]
        if len(vs) < 8: continue
        m = max(1, st.median(v['v'] for v in vs))
        for v in vs: v['r'] = round(v['v'] / m, 2); v['med'] = m; v['subs'] = subs.get(cid, 0); v['hits'] = n[cid]
        ups += vs
    json.dump(dict(found=found, uploads=ups), open(a.out, 'w'), ensure_ascii=False)
    print('found', len(found), '| channels', len({v['cid'] for v in ups}), '| uploads', len(ups))


if __name__ == '__main__': main()
