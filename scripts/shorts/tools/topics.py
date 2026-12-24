# Hit rate by topic over docs/razbor-shorts/niche-*.json.gz: python3 topics.py "regex"
import gzip,json,re,sys,glob
B=json.load(gzip.open(sorted(glob.glob('docs/razbor-shorts/niche-*.json.gz'))[-1],'rt'))
l=[v for v in B if re.search(sys.argv[1],v[4],re.I)];h=[v for v in l if v[3]>=1e6]
print(len(l),'films',len({v[1] for v in l}),'channels; million:',len(h),'by',len({v[1] for v in h}),'channels')
for v in sorted(l,key=lambda v:v[2]): print(v[2],'%.2fM'%(v[3]/1e6),v[1],v[0],v[4][:80])
