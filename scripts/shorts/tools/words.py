# words.py <voice dir> <text.txt> <film>: word times of voice.wav -> src/shorts/<film>/voice.json (run with the q venv)
import sys,os,json,re,soundfile as sf,subprocess,difflib
P,TXT,FILM=sys.argv[1:4];ROOT=str(__import__('pathlib').Path(__file__).resolve().parents[3])
from faster_whisper import WhisperModel
L=json.load(open(P+'/lines.json'));T=[l.strip() for l in open(TXT) if l.strip()];m=WhisperModel(__import__('os').environ.get('FW','small'),device='cpu',compute_type='int8',cpu_threads=4)
subprocess.run(f'ffmpeg -y -v error -i {P}/voice.wav -ac 1 -ar 16000 {P}/w16.wav',shell=True);a,_=sf.read(P+'/w16.wav',dtype='float32');out=[]
n=lambda s:re.sub("[^a-z0-9]","",s.lower())
for (t0,t1),t in zip(L,T):
    s,_=m.transcribe(a[int(max(0,t0-.05)*16000):int((t1+.1)*16000)],language='en',word_timestamps=True,initial_prompt=t)
    H=[w for x in s for w in x.words];W=t.split();A=[n(w) for w in W];B=[n(h.word) for h in H];tm=[None]*len(W)
    for g in difflib.SequenceMatcher(None,A,B,autojunk=False).get_matching_blocks():
        for k in range(g.size): h=H[g.b+k];tm[g.a+k]=[max(t0,t0-.05+h.start),min(t1,t0-.05+h.end)]
    miss=[W[i] for i,x in enumerate(tm) if x is None]
    if miss: print('miss',miss,'heard',[h.word for h in H])
    i=0
    while i<len(W):
        if tm[i] is None:
            j=i
            while j<len(W) and tm[j] is None:j+=1
            a0=tm[i-1][1] if i else t0;b0=tm[j][0] if j<len(W) else t1;ln=[len(x) for x in W[i:j]];c=a0
            for k in range(i,j): d=(b0-a0)*ln[k-i]/sum(ln);tm[k]=[c,c+d];c+=d
            i=j
        else:i+=1
    out+=[[round(x[0],3),round(x[1],3),w] for x,w in zip(tm,W)]
json.dump(dict(lines=L,words=out),open(f'{ROOT}/src/shorts/{FILM}/voice.json','w'))
for l,t in zip(L,T): print(l,t[:50])
print(' '.join(f'{w[2]}@{w[0]}' for w in out))
