#!/usr/bin/env python3
"""Niche scan — what took off in our themes (free; instead of vidIQ, whose credits run out in a minute — the owner 2026-12-17).

  python3 -I scripts/niche-scan.py "window condensation" "mold on wall" [--views] [--max 75] [--n 40] [--top 20] [--json out.json]

Searches YouTube (yt-dlp, installed on first run into ~/.cache/tc-ytdlp — no keys, no credits) and lists the short videos found
(≤ --max s) by views: views, length, channel, title, link. Works from the cloud container for SEARCH only: a video's own page, its
channel's subscribers and downloading are refused there («sign in to confirm you're not a bot») — for a frame-by-frame look at a
video, the owner sends the file (or a screen recording) and scripts/razrez-video.mjs-style contact sheets are made from it with ffmpeg.
"""
import argparse, json, os, subprocess, sys

LIB = os.path.expanduser('~/.cache/tc-ytdlp')


def ytdlp():
    if not os.path.isdir(os.path.join(LIB, 'yt_dlp')):
        os.makedirs(LIB, exist_ok=True)
        print('installing yt-dlp (once) into', LIB, file=sys.stderr)
        subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '--disable-pip-version-check', '--target', LIB, 'yt-dlp'], check=True)
    sys.path.insert(0, LIB)
    import yt_dlp
    return yt_dlp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('queries', nargs='+')
    ap.add_argument('--max', type=int, default=75, help='longest video kept, s (Shorts: ≤ 75)')
    ap.add_argument('--n', type=int, default=40, help='results read per query')
    ap.add_argument('--top', type=int, default=20)
    ap.add_argument('--json')
    ap.add_argument('--views', action='store_true', help='sort by views (YouTube\'s own sort), not by relevance')
    a = ap.parse_args()
    yt_dlp = ytdlp()
    seen = {}
    from urllib.parse import quote_plus
    with yt_dlp.YoutubeDL({'quiet': True, 'no_warnings': True, 'extract_flat': 'in_playlist', 'skip_download': True, 'playlistend': a.n}) as y:
        for q in a.queries:
            # (--views: YouTube's own sort by view count — the real leaders, not the most relevant; '#shorts' in the query, the short
            # ones kept below)
            r = y.extract_info(f'https://www.youtube.com/results?search_query={quote_plus(q + " #shorts")}&sp=CAM%253D' if a.views else f'ytsearch{a.n}:{q}', download=False)
            for e in r.get('entries') or []:
                d, v = e.get('duration'), e.get('view_count')
                if d and v and d <= a.max and e['id'] not in seen:
                    seen[e['id']] = {'views': v, 'sec': int(d), 'channel': e.get('channel') or '', 'title': e.get('title') or '', 'query': q,
                                     'url': f"https://www.youtube.com/shorts/{e['id']}"}
    top = sorted(seen.values(), key=lambda x: -x['views'])[:a.top]
    for x in top:
        print(f"{x['views']:>11,} | {x['sec']:>3} s | {x['channel'][:22]:<22} | {x['title'][:80]} | {x['url']}")
    if a.json:
        with open(a.json, 'w') as f:
            json.dump(top, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
