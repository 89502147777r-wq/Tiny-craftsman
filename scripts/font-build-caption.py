# Our caption font «Tiny Craftsman Caption» (the owner 2026-12-18: our own, not the stock fonts seen in every second short; after the logo —
# heavy narrow capitals, chamfered joints, a small flare at each stroke's free end). Latin capitals (lower case maps to them), digits, signs.
# Each glyph a skeleton of strokes on a 4 x 6 grid, drawn with a pen of the given weight, outlines merged. Needs: pip install fonttools shapely
# Run: python3 scripts/font/build-caption-font.py [out dir]  -> TinyCraftsmanCaption-Heavy.ttf (titles), -Bold.ttf (subs)
import math, sys
from shapely.geometry import Polygon
from shapely.ops import unary_union
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

O = [(1,0),(3,0),(4,1),(4,5),(3,6),(1,6),(0,5),(0,1),(1,0)]
G = {
 'A': (4, [[(0,6),(2,0),(4,6)], [(0.7,4),(3.3,4)]]),
 'B': (4, [[(0,0),(0,6)], [(0,0),(2.8,0),(3.6,0.8),(3.6,2.2),(2.8,3),(0,3)], [(2.8,3),(4,3.9),(4,5.1),(3.1,6),(0,6)]]),
 'C': (4, [[(4,1),(3,0),(1,0),(0,1),(0,5),(1,6),(3,6),(4,5)]]),
 'D': (4, [[(0,0),(0,6),(2.5,6),(4,4.5),(4,1.5),(2.5,0),(0,0)]]),
 'E': (3.6, [[(3.6,0),(0,0),(0,6),(3.6,6)], [(0,3),(2.8,3)]]),
 'F': (3.6, [[(3.6,0),(0,0),(0,6)], [(0,3),(2.8,3)]]),
 'G': (4, [[(4,1),(3,0),(1,0),(0,1),(0,5),(1,6),(3,6),(4,5),(4,3.3),(2.2,3.3)]]),
 'H': (4, [[(0,0),(0,6)], [(4,0),(4,6)], [(0,3),(4,3)]]),
 'I': (0, [[(0,0),(0,6)]]),
 'K': (4, [[(0,0),(0,6)], [(4,0),(0,3.6)], [(1.4,2.6),(4,6)]]),
 'L': (3.6, [[(0,0),(0,6),(3.6,6)]]),
 'M': (5, [[(0,6),(0,0),(2.5,4),(5,0),(5,6)]]),
 'N': (4, [[(0,6),(0,0),(4,6),(4,0)]]),
 'O': (4, [O]),
 'P': (4, [[(0,6),(0,0),(3,0),(4,1),(4,2.3),(3,3.3),(0,3.3)]]),
 'R': (4, [[(0,6),(0,0),(3,0),(4,1),(4,2.3),(3,3.3),(0,3.3)], [(2,3.3),(4,6)]]),
 'S': (4, [[(4,1),(3,0),(1,0),(0,1),(0,2),(1,3),(3,3),(4,4),(4,5),(3,6),(1,6),(0,5)]]),
 'T': (4, [[(0,0),(4,0)], [(2,0),(2,6)]]),
 'U': (4, [[(0,0),(0,5),(1,6),(3,6),(4,5),(4,0)]]),
 'V': (4, [[(0,0),(2,6),(4,0)]]),
 'W': (5.4, [[(0,0),(1.3,6),(2.7,2),(4.1,6),(5.4,0)]]),
 'X': (4, [[(0,0),(4,6)], [(4,0),(0,6)]]),
 'Y': (4, [[(0,0),(2,3),(4,0)], [(2,3),(2,6)]]),
 'Z': (4, [[(0,0),(4,0),(0,6),(4,6)]]),
 '0': (3.6, [[(0.9,0),(2.7,0),(3.6,1),(3.6,5),(2.7,6),(0.9,6),(0,5),(0,1),(0.9,0)]]),
 '1': (2.4, [[(0,1.2),(1.4,0),(1.4,6)]]),
 '2': (3.6, [[(0,1),(1,0),(2.6,0),(3.6,1),(3.6,2.2),(0,6),(3.6,6)]]),
 '3': (3.6, [[(0,0.6),(0.9,0),(2.7,0),(3.6,1),(3.6,2),(2.7,3),(1.4,3)], [(2.7,3),(3.6,4),(3.6,5),(2.7,6),(0.9,6),(0,5.4)]]),
 '4': (3.8, [[(2.9,6),(2.9,0),(0,4),(3.8,4)]]),
 '5': (3.6, [[(3.6,0),(0.3,0),(0,2.8),(2.7,2.6),(3.6,3.5),(3.6,5),(2.7,6),(0.9,6),(0,5.3)]]),
 '6': (3.6, [[(3.4,0.5),(2.7,0),(0.9,0),(0,1),(0,5),(0.9,6),(2.7,6),(3.6,5),(3.6,4),(2.7,3),(0.9,3),(0,4)]]),
 '7': (3.6, [[(0,0),(3.6,0),(1.3,6)]]),
 '8': (3.6, [[(0.9,3),(0,2),(0,1),(0.9,0),(2.7,0),(3.6,1),(3.6,2),(2.7,3),(0.9,3),(0,4),(0,5),(0.9,6),(2.7,6),(3.6,5),(3.6,4),(2.7,3)]]),
 '9': (3.6, [[(0.2,5.5),(0.9,6),(2.7,6),(3.6,5),(3.6,1),(2.7,0),(0.9,0),(0,1),(0,2),(0.9,3),(2.7,3),(3.6,2)]]),
 '°': (1.6, [[(0.4,0),(1.2,0),(1.6,0.4),(1.6,1.2),(1.2,1.6),(0.4,1.6),(0,1.2),(0,0.4),(0.4,0)]]),
 '−': (2.8, [[(0,3),(2.8,3)]]),
 '-': (2.8, [[(0,3),(2.8,3)]]),
 '%': (4, [[(0,6),(4,0)], [(0.4,0),(1.2,0),(1.2,1.4),(0.4,1.4),(0.4,0)], [(2.8,4.6),(3.6,4.6),(3.6,6),(2.8,6),(2.8,4.6)]]),
 "'": (0, [[(0,0),(0,1.6)]]),
 '.': (0, [[(0,5.6),(0,6)]]),
}


def oct_(c, r):
    return [(c[0] + r * math.cos(math.pi / 8 + k * math.pi / 4), c[1] + r * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]

def glyph_polys(strokes, w, flare=0.22):
    polys = []
    for st in strokes:
        closed = st[0] == st[-1]
        for i, (a, b) in enumerate(zip(st, st[1:])):
            L = math.dist(a, b)
            if L < 1e-6: continue
            tx, ty = (b[0] - a[0]) / L, (b[1] - a[1]) / L; nx, ny = -ty, tx
            fa = 1 + flare if (i == 0 and not closed) else 1.0
            fb = 1 + flare if (i == len(st) - 2 and not closed) else 1.0
            h = w / 2; k = min(0.35 * L, 0.9 * w)   # the flare over the last k of the stroke
            ea = 0 if fa > 1 else 0; eb = 0
            pa = (a[0] - tx * ea, a[1] - ty * ea); pb = (b[0] + tx * eb, b[1] + ty * eb)
            ma = (a[0] + tx * k, a[1] + ty * k); mb = (b[0] - tx * k, b[1] - ty * k)
            polys.append([(pa[0] + nx * h * fa, pa[1] + ny * h * fa), (ma[0] + nx * h, ma[1] + ny * h), (mb[0] + nx * h, mb[1] + ny * h), (pb[0] + nx * h * fb, pb[1] + ny * h * fb),
                          (pb[0] - nx * h * fb, pb[1] - ny * h * fb), (mb[0] - nx * h, mb[1] - ny * h), (ma[0] - nx * h, ma[1] - ny * h), (pa[0] - nx * h * fa, pa[1] - ny * h * fa)])
        for j, p in enumerate(st):   # the joints: chamfered (an octagon), not round
            if 0 < j < len(st) - 1 or closed: polys.append(oct_(p, w / 2 / math.cos(math.pi / 8)))
    return polys


O = [(1,0),(3,0),(4,1),(4,5),(3,6),(1,6),(0,5),(0,1),(1,0)]
G.update({
 'J': (3.6, [[(3.6,0),(3.6,5),(2.7,6),(0.9,6),(0,5)]]),
 'Q': (4, [O, [(2.6,4.4),(4.3,6.4)]]),
 '—': (4.6, [[(0,3.2),(4.6,3.2)]]),
 '+': (4, [[(0,3.1),(4,3.1)], [(2,1.1),(2,5.1)]]),
 '−': (3.6, [[(0,3.1),(3.6,3.1)]]),
 '-': (3.2, [[(0,3.1),(3.2,3.1)]]),
 '=': (4, [[(0,2.0),(4,2.0)], [(0,4.2),(4,4.2)]]),
 '×': (3.6, [[(0,1.3),(3.6,4.9)], [(3.6,1.3),(0,4.9)]]),
 '/': (3, [[(0,6.4),(3,-0.4)]]),
 ',': (0, [[(0.2,5.3),(-0.4,6.9)]]),
 ':': (0, [[(0,1.4),(0,2.2)], [(0,5.2),(0,6)]]),
 '!': (0, [[(0,0),(0,4.0)], [(0,5.2),(0,6)]]),
 '.': (0, [[(0,5.2),(0,6)]]),
 '?': (3.4, [[(0,1),(1,0),(2.4,0),(3.4,1),(3.4,2.2),(1.7,3.4),(1.7,4.3)], [(1.7,5.6),(1.7,6)]]),
 '"': (1.3, [[(0,0),(0,1.6)], [(1.3,0),(1.3,1.6)]]),
 '(': (1.3, [[(1.3,-0.4),(0,1),(0,5),(1.3,6.4)]]),
 ')': (1.3, [[(0,-0.4),(1.3,1),(1.3,5),(0,6.4)]]),
 '→': (4.6, [[(0,3.2),(4.4,3.2)], [(2.8,1.6),(4.4,3.2),(2.8,4.8)]]),
})

def build(name, weight, out):
    UPM, CAP = 1000, 700
    u = CAP / 6; w = weight * CAP; cond = 0.62; sb = 0.3 * u
    order = ['.notdef', 'space'] + sorted(G)
    names = {ch: ('uni%04X' % ord(ch)) for ch in G}
    glyphs, adv = {}, {}
    pen = TTGlyphPen(None); glyphs['.notdef'] = pen.glyph(); adv['.notdef'] = (int(3 * u), 0)
    pen = TTGlyphPen(None); glyphs['space'] = pen.glyph(); adv['space'] = (int(2.2 * u + w * 0.5), 0)
    for ch, (gw, strokes) in G.items():
        x0 = sb + w / 2
        sk = [[(x0 + px * u * cond, CAP - (w / 2 + py * (CAP - w) / 6)) for px, py in st] for st in strokes]
        shape = unary_union([Polygon(p).buffer(0) for p in glyph_polys(sk, w)]).simplify(0.6)
        geoms = getattr(shape, 'geoms', [shape])
        pen = TTGlyphPen(None)
        for g in geoms:
            from shapely.geometry.polygon import orient
            g = orient(g, sign=-1.0)   # TrueType: outer clockwise
            for ring in [g.exterior] + list(g.interiors):
                pts = list(ring.coords)[:-1]
                pen.moveTo((round(pts[0][0]), round(pts[0][1])))
                for p in pts[1:]: pen.lineTo((round(p[0]), round(p[1])))
                pen.closePath()
        glyphs[names[ch]] = pen.glyph()
        minx = min(g.bounds[0] for g in geoms)
        adv[names[ch]] = (int(gw * u * cond + w + 2 * sb), int(minx))
    order = ['.notdef', 'space'] + [names[c] for c in sorted(G)]
    fb = FontBuilder(UPM, isTTF=True); fb.setupGlyphOrder(order)
    cmap = {32: 'space'}
    for ch in G:
        cmap[ord(ch)] = names[ch]
        if ch.isalpha() and ch.lower() != ch: cmap[ord(ch.lower())] = names[ch]   # (lower case drawn as capitals: captions are all caps)
    cmap[ord('-')] = names['−'] if '−' in G else names['-']
    fb.setupCharacterMap(cmap); fb.setupGlyf(glyphs); fb.setupHorizontalMetrics(adv)
    fb.setupHorizontalHeader(ascent=860, descent=-200)
    fb.setupNameTable({'familyName': 'Tiny Craftsman Caption', 'styleName': name, 'uniqueFontIdentifier': 'TinyCraftsmanCaption-' + name, 'fullName': 'Tiny Craftsman Caption ' + name,
                       'psName': 'TinyCraftsmanCaption-' + name, 'version': '0.1', 'copyright': 'Tiny Craftsman, own drawing'})
    fb.setupOS2(sTypoAscender=860, sTypoDescender=-200, usWinAscent=900, usWinDescent=220, sCapHeight=CAP, sxHeight=CAP)
    fb.setupPost(); fb.save(out); print('saved', out, len(G), 'glyphs')

import os
out = sys.argv[1] if len(sys.argv) > 1 else 'assets/fonts'
build('Heavy', 0.2, os.path.join(out, 'TinyCraftsmanCaption-Heavy.ttf'))
build('Bold', 0.15, os.path.join(out, 'TinyCraftsmanCaption-Bold.ttf'))
