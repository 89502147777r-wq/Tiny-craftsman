#!/bin/bash
# voice-fit.sh <dir with 01v.wav…> <film> [words a second, 3.55] [pauses after lines, '{"10":0.9}']: joins the lines at one speed, writes the words' times to src/shorts/<film>/voice.json. Run in the voice folder (its venv is q/).
R=$(cd "$(dirname "$0")/../../.." && pwd); D=$1; F=$2; WS=${3:-3.55}; PA=${4:-{\}}
q/bin/python - "$D" "$R/src/shorts/$F/delivery.json" <<'P'
import sys,json
open(sys.argv[1]+'/text.txt','w').write('\n'.join(x[0] for x in json.load(open(sys.argv[2]))))
P
q/bin/python $R/scripts/shorts/voice-join2.py $D '{"tempo":1.0,"pause":0.14,"lines":{}}' > /dev/null
O=$(q/bin/python - "$D" "$WS" "$PA" <<'P'
import sys,json
D,W,A=sys.argv[1],float(sys.argv[2]),json.loads(sys.argv[3]);L=json.load(open(D+'/lines.json'));T=open(D+'/text.txt').read().split('\n')
print(json.dumps({'tempo':1.2,'pause':.14,'lines':{str(i):{'t':round(min(1.5,max(1.0,(b-a)/(len(t.split())/W))),2),**({'p':A[str(i)]} if str(i) in A else {})} for i,((a,b),t) in enumerate(zip(L,T),1)}}))
P
); q/bin/python $R/scripts/shorts/voice-join2.py $D "$O"; q/bin/python $R/scripts/shorts/tools/words.py $D $D/text.txt $F
