# Words the voice says that are not in the text, and words it swallows, line by line: python extra-words.py <dir with 01v.wav…> <film> (in the voice folder's venv q/, the whisper model in fw/).
# 2027-01-02: «complied as his king» was read into the pause of a line of «rise»; the joined voice hid it as a silence. Look at every line named, by ear or by its times.
import sys,re,json,os,difflib,numpy as np,soundfile as sf
from faster_whisper import WhisperModel
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../..');D,F=sys.argv[1:3];L=json.load(open(f'{R}/src/shorts/{F}/delivery.json'));m=WhisperModel(os.environ.get('FW','fw'),device='cpu',compute_type='int8',cpu_threads=4);bad=0
W=lambda s:re.findall(r"[a-z0-9']+",s.lower())
for i,x in enumerate(L,1):
  w,r=sf.read(f'{D}/{i:02d}v.wav',dtype='float32');w=w if w.ndim==1 else w[:,0];w=np.interp(np.arange(int(len(w)*16000/r))*r/16000,np.arange(len(w)),w).astype('float32')
  h=W(' '.join(s.text for s in m.transcribe(w,language='en')[0]));t=W(x[0]);o=[(a,t[i1:i2],h[j1:j2]) for a,i1,i2,j1,j2 in difflib.SequenceMatcher(None,t,h,False).get_opcodes() if a!='equal']
  big=[q for q in o if abs(len(q[1])-len(q[2]))>=2 or q[0]!='replace']
  if o:print(i,'LOOK' if big else 'same length',o);bad+=bool(big)
print('ok' if not bad else f'{bad} to hear')
