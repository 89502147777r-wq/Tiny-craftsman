# rev.py <film>: events that run backwards (BACK) or poses out of order (POSE)
# ss/lin(a, b, t) written with T./S[] times: print those that run backwards with the real words
import re,json,sys
ROOT=str(__import__('pathlib').Path(__file__).resolve().parents[3])
f=sys.argv[1];s=open(f'{ROOT}/src/shorts/{f}/film.js').read();D=json.load(open(f'{ROOT}/src/shorts/{f}/voice.json'));L=[None]+D['lines']
def at(n,w,k=0): return [a[0] for a in D['words'] if L[n][0]-.12<=a[0]<L[n][1] and re.sub("[^a-z'-]","",a[2].lower())==w][k]
T={m[0]:at(int(m[1]),m[2],int(m[3] or 0)) for m in re.findall(r"(\w+): at\((\d+), '([^']+)'(?:, (\d+))?\)",s)};S=[l and l[0] for l in L];DUR=L[-1][1]+.7;g=dict(DUR=DUR,S=S,B0=S[2]-.12,C0=S[3]-.08)
class O: pass
o=O();o.__dict__.update(T);g['T']=o
def ev(x):
  try: return eval(x,g)
  except Exception: return None
for m in re.finditer(r"(ss|lin|span)\(([^(),]+), ([^(),]+), t\)",s):
  a,b=ev(m[2]),ev(m[3])
  if a is not None and b is not None and b-a<.06 and not re.fullmatch(r'[\d. -]+',m[2]): print('BACK',m[0],round(a,2),round(b,2))
P=[(ev(x),x) for x in re.findall(r"\n?  ?\[([TS][^,\]]*(?:\][^,]*)?), '",s)]
for (a,x),(b,y) in zip(P,P[1:]):
  if a and b and b<a: print('POSE',x,a,y,b)
