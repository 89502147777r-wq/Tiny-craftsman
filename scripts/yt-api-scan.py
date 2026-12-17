#!/usr/bin/env python3
"""Fresh viral Shorts by YouTube Data API v3 (free 10 000 units a day; the key — env YOUTUBE_API_KEY, the owner 2026-12-17).

  python3 -I scripts/yt-api-scan.py "wall crack" "lintel crack" [--days 180] [--max 180] [--n 50] [--top 25] [--region US] [--json out.json]

For each query: search.list (order=viewCount, type=video, videoDuration=short (< 4 min), publishedAfter = now − days; 100 units), then
videos.list (views, likes, comments, length, date; 1 unit / 50) and channels.list (subscribers; 1 unit / 50). Keeps ≤ --max s (Shorts:
up to 3 min). Prints by views: views, × the channel's subscribers (the outlier ratio vidIQ gave), likes, comments, length, date, channel,
title, link. Orientation isn't in the API: a fresh video ≤ 3 min is almost always a Short; the file sent for a breakdown shows it surely.
"""
import argparse, datetime as dt, json, os, re, sys, urllib.error, urllib.parse, urllib.request

API = 'https://www.googleapis.com/youtube/v3/'


def get(path, **q):
    q['key'] = os.environ.get('YOUTUBE_API_KEY', '').strip().strip(';,"\'')  # the stored key came with a trailing ';' (2026-12-17)
    try:
        with urllib.request.urlopen(API + path + '?' + urllib.parse.urlencode(q), timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:  # the API's own reason (quota, key, bad parameter), never the key itself
        try: err = json.load(e).get('error', {})
        except Exception: err = {}
        sys.exit(f"YouTube API {e.code} on {path}: {err.get('message', e.reason)} {[x.get('reason') for x in err.get('errors', [])]}")


def secs(iso):
    m = re.match(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', iso or '')
    d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return d * 86400 + h * 3600 + mi * 60 + s


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('queries', nargs='+')
    ap.add_argument('--days', type=int, default=180)
    ap.add_argument('--max', type=int, default=180)
    ap.add_argument('--n', type=int, default=50)
    ap.add_argument('--top', type=int, default=25)
    ap.add_argument('--region')
    ap.add_argument('--json')
    a = ap.parse_args()
    if not os.environ.get('YOUTUBE_API_KEY'): sys.exit('no YOUTUBE_API_KEY in the environment (a new session picks it up)')
    after = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=a.days)).strftime('%Y-%m-%dT%H:%M:%SZ')
    ids = {}
    for q in a.queries:
        extra = {'regionCode': a.region} if a.region else {}
        r = get('search', part='id', q=q, type='video', order='viewCount', videoDuration='short', publishedAfter=after, maxResults=min(50, a.n), **extra)
        for it in r.get('items', []): ids.setdefault(it['id']['videoId'], q)
    vids = []
    idl = list(ids)
    for i in range(0, len(idl), 50):
        for v in get('videos', part='snippet,statistics,contentDetails', id=','.join(idl[i:i + 50])).get('items', []):
            s = secs(v['contentDetails'].get('duration'))
            if s <= a.max: vids.append({'id': v['id'], 'sec': s, 'views': int(v['statistics'].get('viewCount', 0)), 'likes': int(v['statistics'].get('likeCount', 0)),
                                         'comments': int(v['statistics'].get('commentCount', 0)), 'date': v['snippet']['publishedAt'][:10], 'channel': v['snippet']['channelTitle'],
                                         'channelId': v['snippet']['channelId'], 'title': v['snippet']['title'], 'query': ids[v['id']], 'url': f"https://www.youtube.com/shorts/{v['id']}"})
    chs = list({v['channelId'] for v in vids}); subs = {}
    for i in range(0, len(chs), 50):
        for c in get('channels', part='statistics', id=','.join(chs[i:i + 50])).get('items', []): subs[c['id']] = int(c['statistics'].get('subscriberCount', 0) or 0)
    for v in vids: v['subs'] = subs.get(v['channelId'], 0); v['x'] = round(v['views'] / v['subs'], 1) if v['subs'] else None
    top = sorted(vids, key=lambda v: -v['views'])[:a.top]
    for v in top:
        print(f"{v['views']:>11,} | ×{(v['x'] if v['x'] is not None else 0):>6} подп. {v['subs']:>9,} | ♥ {v['likes']:>8,} | 💬 {v['comments']:>6,} | {v['sec']:>3} с | {v['date']} | {v['channel'][:20]:<20} | {v['title'][:70]} | {v['url']}")
    if a.json:
        with open(a.json, 'w') as f: json.dump(top, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
