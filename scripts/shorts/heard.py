# What the voice says somebody is heard doing must be heard: python3 scripts/shorts/heard.py [film ...]
# (the owner, 2026-12-25: the neighbour laughed in the driveway film without a sound). Every such word of voice.json must be
# named in at(<line>,'<word>') of the film's mix; a word that makes no sound there goes to SILENT with the reason.
import json, re, sys, glob, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
WORD = r"^(laugh|giggl|chuckl|scream|yell|shout|whistl|snor|sneez|cough|sob|clap|cheer|knock|ring|bark|meow|bleat|whinn|explod|shatter|crash|slam|crack|crumbl|collaps|buzz|humm?s?$|rumbl|splash)"
SILENT = {('flood', 'yells'): 'he shouts the line the narrator reads', ('bunker', 'knocked'): 'knocked out the power',
          ('coder', 'cracks'): '"No more cracks!"', ('dogs', 'whistles'): 'whis(E(11))'}
# the owner, 2026-12-26: the word «congratulations» in no film, no moral «that's why»; a false win and its «but» in one breath. The films before that day are out already
OLD = {'mouse', 'coder', 'wall', 'drive', 'bunker', 'shelter', 'bees', 'wood', 'dogs', 'horse', 'flood', 'pond'}
MIX = {'bunker': 'bunkers', 'shelter': 'bunkers'}; bad = 0
for p in sorted(glob.glob('src/shorts/*/voice.json')):
    f = p.split('/')[2]; m = f'scripts/shorts/{MIX.get(f, f)}-mix.py'
    if sys.argv[1:] and f not in sys.argv[1:] or not os.path.exists(m): continue
    src = open(m).read()
    for t, _, w in (x[:3] for x in json.load(open(p))['words']):
        w = re.sub("[^a-z'-]", '', w.lower())
        if re.match(WORD, w) and (f, w) not in SILENT and not re.search(r"""at\(\d+,\s*["']%s["']""" % re.escape(w), src): bad += 1; print(f'{f} {t:.2f} "{w}": no sound')
for p in sorted(glob.glob('src/shorts/*/voice.json')):
    f = p.split('/')[2]; W = json.load(open(p))['words']; T = ' '.join(re.sub("[^a-z' -]", '', x[2].lower()) for x in W)
    if f in OLD or (sys.argv[1:] and f not in sys.argv[1:]): continue
    for w in re.findall(r"congratulat\w*|that's why|that is why", T): bad += 1; print(f'{f} "{w}": the owner does not want it in any film')
print('ok' if not bad else f'{bad} to check'); sys.exit(bool(bad))
