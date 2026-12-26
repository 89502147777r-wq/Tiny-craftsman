#!/usr/bin/env python3
"""Video breakdown — everything measurable in a video, for the full breakdown by docs/video-breakdown.md (the owner 2026-12-17).

  python3 scripts/video-breakdown.py <video> <out_dir>

Writes <out_dir>/report.md (the numbers) and the pictures to look at:
  hook.png      — the first 3 s, every frame (the hook);
  sheet*.png    — every 0,1 s, timestamped, 12 × 5 a sheet;
  shots.png     — one frame from the middle of each shot (number, time, length, its 5 colours);
  text/*.png    — each on-screen text, cut out at full size (font, colours, outline judged on these) + its first 0,4 s frame by frame
                  (how it comes in);
  timeline.png  — loudness by 0,1 s with the cuts, the sound hits and the texts on one time axis;
  spectrum.png  — the sound's spectrogram (voice / music / effects).
Needs ffmpeg, Pillow, numpy, tesseract (eng+rus; installed with apt if missing — the cloud container is root).
"""
import json, os, re, shutil, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw

def run(cmd, **k): return subprocess.run(cmd, capture_output=True, text=True, **k)

def need_tesseract():
    if shutil.which('tesseract'): return
    print('installing tesseract (once)…', file=sys.stderr)
    run(['apt-get', 'update', '-q']); run(['apt-get', 'install', '-y', '-q', 'tesseract-ocr', 'tesseract-ocr-eng', 'tesseract-ocr-rus'])

def frames(path, fps, w):
    """all frames at fps, w px wide → (times, array N×H×W×3)"""
    p = json.loads(run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', path]).stdout)['streams'][0]
    h = int(round(p['height'] * w / p['width'] / 2) * 2)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps={fps},scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)
    return np.arange(len(a)) / fps, a

def hexc(c): return '#%02x%02x%02x' % tuple(int(v) for v in c)

def palette(img, n=5):
    q = Image.fromarray(img).convert('RGB').quantize(n, method=Image.Quantize.MEDIANCUT); pal = q.getpalette()[:3 * n]; cnt = sorted(q.getcolors(), reverse=True)
    tot = sum(c for c, _ in cnt); return [(hexc(pal[3 * i:3 * i + 3]), round(100 * c / tot)) for c, i in cnt]

def sheet(imgs, labels, cols, out, tw=180):
    if not imgs: return
    th = int(imgs[0].shape[0] * tw / imgs[0].shape[1]); rows = (len(imgs) + cols - 1) // cols
    S = Image.new('RGB', (cols * tw, rows * th), 'black'); d = ImageDraw.Draw(S)
    for i, (im, lb) in enumerate(zip(imgs, labels)):
        x, y = (i % cols) * tw, (i // cols) * th; S.paste(Image.fromarray(im).resize((tw, th)), (x, y))
        d.rectangle([x, y, x + 8 * len(lb) + 4, y + 14], fill='black'); d.text((x + 2, y + 1), lb, fill='yellow')
    S.save(out)

def main(path, out):
    os.makedirs(out, exist_ok=True); os.makedirs(f'{out}/text', exist_ok=True)
    pr = json.loads(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,channels,sample_rate', '-of', 'json', path]).stdout)
    v = next(s for s in pr['streams'] if s['codec_type'] == 'video'); a = next((s for s in pr['streams'] if s['codec_type'] == 'audio'), None)
    dur = float(pr['format']['duration']); num, den = map(int, v['r_frame_rate'].split('/')); fps = num / den; W, H = v['width'], v['height']
    R = [f'# Разбор: {os.path.basename(path)}', '', '## 0. Паспорт', f'- длина {dur:.2f} с; {W}×{H} ({W / H:.3f}); {fps:.2f} кадр/с; видео {v["codec_name"]}; '
         f'битрейт {int(pr["format"].get("bit_rate", 0)) // 1000} кбит/с; звук: {a["codec_name"] + ", " + str(a.get("channels")) + " кан." if a else "нет"}']

    # ---- frames at 10 / s (360 wide): cuts, motion, brightness, the 0,1 s sheets
    t10, F = frames(path, 10, 360)
    hist = np.stack([np.concatenate([np.histogram(f[..., c], 32, (0, 256))[0] for c in range(3)]) for f in F]).astype(float); hist /= hist.sum(1, keepdims=True)
    hd = np.r_[0, np.abs(np.diff(hist, axis=0)).sum(1)]; md = np.r_[0, np.abs(np.diff(F.astype(np.int16), axis=0)).mean((1, 2, 3))]
    thr = max(0.35, np.percentile(hd, 95) * 0.9 if len(hd) > 20 else 0.35)
    cuts = [round(t10[i], 1) for i in range(1, len(hd)) if hd[i] > thr and (i < 2 or hd[i] >= hd[i - 1])]
    bounds = [0.0] + cuts + [dur]; shots = [(bounds[i], bounds[i + 1]) for i in range(len(bounds) - 1) if bounds[i + 1] - bounds[i] > 0.05]
    L = [b - a2 for a2, b in shots]
    for k in range(0, len(F), 60): sheet(list(F[k:k + 60]), [f'{t:.1f}' for t in t10[k:k + 60]], 12, f'{out}/sheet{k // 60}.png')

    # ---- the hook: the first 3 s, every frame
    th_, FH = frames(path, fps, 270); n3 = min(len(FH), int(round(3 * fps)))
    sheet(list(FH[:n3]), [f'{t:.2f}' for t in th_[:n3]], 10, f'{out}/hook.png', 135)

    # ---- shots: the middle frame of each, full size; its colours
    shot_imgs, shot_rows = [], []
    for i, (s0, s1) in enumerate(shots):
        m = (s0 + s1) / 2; f = f'{out}/shot{i:02d}.png'
        run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{m:.3f}', '-i', path, '-frames:v', '1', f])
        im = np.asarray(Image.open(f).convert('RGB')); shot_imgs.append(im[::4, ::4])
        y = im.mean(2); sat = (im.max(2).astype(int) - im.min(2)).mean()
        shot_rows.append(f'| {i + 1} | {s0:.1f}–{s1:.1f} | {s1 - s0:.2f} | {y.mean():.0f} | {y.std():.0f} | {sat:.0f} | ' + ' '.join(f'{h} {p}%' for h, p in palette(im)) + ' |')
        os.remove(f)
    sheet(shot_imgs, [f'{i + 1}: {s0:.1f}s ({s1 - s0:.1f})' for i, (s0, s1) in enumerate(shots)], 6, f'{out}/shots.png', 220)

    # ---- on-screen text: OCR every 0,25 s at full size, grouped into texts (same words, overlapping place)
    need_tesseract(); tq, FT = frames(path, 4, W)
    import difflib, tempfile
    from concurrent.futures import ThreadPoolExecutor
    os.environ['OMP_THREAD_LIMIT'] = '1'   # (one thread a word-reader, three at once: tesseract's own threads only fight each other)
    def ocr(img):
        # (a file of its own: two breakdowns side by side wrote over each other's)
        fd, png = tempfile.mkstemp('.png'); os.close(fd); Image.fromarray(img).save(png); out_ = []
        for l in run(['tesseract', png, '-', '-l', 'eng+rus', '--psm', '11', 'tsv']).stdout.splitlines()[1:]:
            c = l.split('\t')
            if len(c) == 12 and c[11].strip() and float(c[10]) >= 70 and len(re.findall(r'\w', c[11])) >= 2: out_.append((c[11], *map(int, c[6:10])))
        os.remove(png); return out_
    def bright(f): mx = f.max(2).astype(float); return np.stack([((mx - mx.min()) / (np.ptp(mx) or 1) * 255).astype(np.uint8)] * 3, 2)
    with ThreadPoolExecutor(3) as ex: read = list(ex.map(lambda f: (ocr(f), ocr(bright(f))), FT))
    seen = []
    for t, f, (words, more) in zip(tq, FT, read):
        # (two looks: the plain grey and the brightest channel stretched — coloured titles read in the second)
        for w2 in more:
            if not any(abs(w2[1] - q[1]) < q[3] / 2 and abs(w2[2] - q[2]) < q[4] / 2 for q in words): words.append(w2)
        if not words: continue
        words.sort(key=lambda q: (q[2], q[1])); lines = []
        for wd in words:
            for ln in lines:
                if abs((ln[-1][2] + ln[-1][4] / 2) - (wd[2] + wd[4] / 2)) < 0.5 * wd[4] and abs(ln[-1][4] - wd[4]) < 0.5 * wd[4]: ln.append(wd); break
            else: lines.append([wd])
        for ln in lines:
            txt = ' '.join(q[0] for q in sorted(ln, key=lambda q: q[1]))
            if len(re.findall(r'\w', txt)) < 3: continue
            x0 = min(q[1] for q in ln); y0 = min(q[2] for q in ln); x1 = max(q[1] + q[3] for q in ln); y1 = max(q[2] + q[4] for q in ln)
            # (the same text: near the same place, read alike — OCR reads a word a little differently frame to frame)
            ev = next((e for e in seen if t - e['t1'] <= 0.5 and abs(e['box'][1] - y0) < max(0.03 * H, y1 - y0) and min(e['box'][2], x1) - max(e['box'][0], x0) > 0
                       and difflib.SequenceMatcher(None, e['best'].lower(), txt.lower()).ratio() >= 0.5), None)
            if ev:
                ev['t1'] = t; ev['n'] += 1; ev['var'][txt] = ev['var'].get(txt, 0) + 1; ev['best'] = max(ev['var'], key=lambda k: (ev['var'][k], len(k)))
                if len(txt) >= len(ev['txt']): ev.update(txt=txt, box=(x0, y0, x1, y1), f=f, h=float(np.median([q[4] for q in ln])))
                continue
            seen.append({'txt': txt, 'best': txt, 'var': {txt: 1}, 'n': 1, 't0': t, 't1': t, 'box': (x0, y0, x1, y1), 'h': float(np.median([q[4] for q in ln])), 'f': f})
    # (kept: seen at least twice (≥ 0,5 s) — a single reading is mostly an edge read as letters)
    seen = [dict(e, txt=e['best']) for e in seen if e['n'] >= 2]
    trows = []
    for i, e in enumerate(seen):
        x0, y0, x1, y1 = e['box']; f = e['f']; pad = int(0.6 * (y1 - y0)) + 6
        crop = f[max(0, y0 - pad):min(H, y1 + pad), max(0, x0 - pad):min(W, x1 + pad)]; Image.fromarray(crop).save(f'{out}/text/{i:02d}.png')
        box = f[y0:y1, x0:x1].reshape(-1, 3).astype(int); lum = box.mean(1)
        # (the glyphs vs what is round them: the brightest and darkest tenths of the box — fill, outline / plate)
        hi, lo = box[lum >= np.percentile(lum, 90)].mean(0), box[lum <= np.percentile(lum, 10)].mean(0)
        ring = np.concatenate([f[max(0, y0 - pad):y0, x0:x1].reshape(-1, 3), f[y1:min(H, y1 + pad), x0:x1].reshape(-1, 3)]).astype(int)
        bg = ring.mean(0) if len(ring) else lo
        n = len(e['txt'].split()); shown = e['t1'] - e['t0'] + 0.25; need = 0.3 + 0.25 * n
        safe = 'да' if y0 / H >= 0.12 and y1 / H <= 0.80 and x1 / W <= 0.85 else 'НЕТ'
        trows.append(f'| {i:02d} | «{e["txt"]}» | {n} | {e["t0"]:.2f}–{e["t1"] + 0.25:.2f} | {shown:.2f} ({"хватает" if shown >= need else "МАЛО"}, нужно {need:.1f}) | '
                     f'{100 * e["h"] / H:.1f} % ({e["h"] * 1920 / H:.0f} px@1920) | {100 * y0 / H:.0f}–{100 * y1 / H:.0f} % сверху, {100 * x0 / W:.0f}–{100 * x1 / W:.0f} % слева | '
                     f'{hexc(hi)} / {hexc(lo)} / фон {hexc(bg)} | {safe} |')
        # (how it comes in: its first 0,4 s, every frame)
        st0 = max(0, e['t0'] - 0.25); run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{st0:.3f}', '-t', '0.45', '-i', path, '-vf', f'crop={x1 - x0 + 2 * pad}:{y1 - y0 + 2 * pad}:{max(0, x0 - pad)}:{max(0, y0 - pad)},scale=300:-2,tile=1x{max(2, int(0.45 * fps))}', '-frames:v', '1', f'{out}/text/{i:02d}_in.png'])

    # ---- sound: loudness every 0,1 s (EBU R128 momentary), the whole, the peak, silence, the hits; the spectrogram
    A = []; integ = lra = peak = None; hits = []; sil = []
    if a:
        e = run(['ffmpeg', '-v', 'info', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr
        for m in re.finditer(r't:\s*([\d.]+).*?M:\s*(-?[\d.]+|-inf)', e): A.append((float(m.group(1)), -70.0 if 'inf' in m.group(2) else float(m.group(2))))
        integ = re.search(r'I:\s*(-?[\d.]+) LUFS', e.split('Summary:')[-1]); lra = re.search(r'LRA:\s*([\d.]+) LU', e.split('Summary:')[-1]); peak = re.search(r'Peak:\s*(-?[\d.]+) dBFS', e.split('Summary:')[-1])
        s = run(['ffmpeg', '-v', 'info', '-i', path, '-af', 'silencedetect=n=-45dB:d=0.3', '-f', 'null', '-']).stderr
        sil = re.findall(r'silence_start: ([\d.]+)|silence_end: ([\d.]+)', s)
        an = np.array(A) if A else np.zeros((0, 2))
        for i in range(2, len(an)):
            if an[i, 1] - an[i - 2, 1] > 6 and an[i, 1] > -40 and (not hits or an[i, 0] - hits[-1] > 0.25): hits.append(round(an[i, 0], 2))
        run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-lavfi', 'showspectrumpic=s=1200x400:legend=1:scale=log', f'{out}/spectrum.png'])
    # ---- the timeline: loudness, cuts (white), hits (orange), texts (bars), motion (blue)
    TW, TH = 1400, 360; T = Image.new('RGB', (TW, TH), (18, 18, 20)); d = ImageDraw.Draw(T); X = lambda t: int(40 + (TW - 60) * t / dur)
    for s_ in range(int(dur) + 1): d.line([X(s_), 0, X(s_), TH], fill=(45, 45, 50)); d.text((X(s_) + 2, TH - 14), str(s_), fill=(150, 150, 150))
    if A: d.line([(X(t), 200 - 3 * (m + 70)) for t, m in A if t <= dur], fill=(120, 220, 120), width=2)
    if len(md): mm = md / (md.max() or 1); d.line([(X(t), 230 - 60 * m) for t, m in zip(t10, mm)], fill=(90, 150, 255), width=1)
    for c in cuts: d.line([X(c), 0, X(c), 240], fill='white', width=2)
    for h in hits: d.line([X(h), 0, X(h), 30], fill=(255, 150, 40), width=3)
    for i, e in enumerate(seen): y = 250 + (i % 5) * 18; d.rectangle([X(e['t0']), y, X(e['t1'] + 0.25), y + 12], fill=(230, 200, 60)); d.text((X(e['t0']) + 2, y), e['txt'][:24], fill='black')
    T.save(f'{out}/timeline.png')

    # ---- the report
    R += ['', '## 3. Монтаж (склейки по смене картинки)', f'- склеек {len(cuts)}: ' + ', '.join(f'{c:.1f}' for c in cuts),
          f'- планов {len(shots)}; длина плана: мин {min(L):.2f}, средн. {np.mean(L):.2f}, макс {max(L):.2f} с; темп {60 * len(shots) / dur:.0f} планов/мин',
          '- склейки в такт звуку (±0,1 с от удара): ' + (f'{sum(any(abs(c - h) <= 0.1 for h in hits) for c in cuts)} из {len(cuts)}' if hits else 'нет ударов'),
          '', '## 4 / 7. Планы: время, яркость (0–255), контраст, насыщенность, 5 цветов', '| # | с | длина | ярк. | контр. | насыщ. | цвета |', '|---|---|---|---|---|---|---|', *shot_rows,
          '', '## 5. Текст на экране (OCR; шрифт, обводка, тень, анимация — по вырезкам text/NN.png и text/NN_in.png)',
          '| # | текст | слов | на экране, с | висит, с | высота букв | место | цвет заливки / тёмное / фон | безоп. зона |', '|---|---|---|---|---|---|---|---|---|', *trows,
          '', '## 8. Звук', f'- громкость общая {integ.group(1) if integ else "—"} LUFS, разброс {lra.group(1) if lra else "—"} LU, пик {peak.group(1) if peak else "—"} dBFS',
          '- удары (рост громкости > 6 LU за 0,2 с): ' + (', '.join(f'{h:.2f}' for h in hits) or 'нет'),
          '- тишина (< −45 дБ, ≥ 0,3 с): ' + (', '.join(x or y for x, y in sil) or 'нет'),
          '', '## 9. Ритм по секундам (что нового: С — склейка, Т — текст, У — удар звука; движение 0–9)', '| с | новое | движение |', '|---|---|---|']
    mv = md / (md.max() or 1)
    for s_ in range(int(np.ceil(dur))):
        new = ('С' * sum(s_ <= c < s_ + 1 for c in cuts)) + ('Т' * sum(s_ <= e['t0'] < s_ + 1 for e in seen)) + ('У' * sum(s_ <= h < s_ + 1 for h in hits))
        m = mv[(t10 >= s_) & (t10 < s_ + 1)]; R.append(f'| {s_}–{s_ + 1} | {new or "— ничего нового"} | {int(9 * m.mean()) if len(m) else 0} |')
    R += ['', 'Картинки: hook.png (первые 3 с покадрово), sheet*.png (каждые 0,1 с), shots.png (планы), text/ (надписи и их появление), timeline.png, spectrum.png.']
    open(f'{out}/report.md', 'w').write('\n'.join(R) + '\n'); print(f'{out}/report.md')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
