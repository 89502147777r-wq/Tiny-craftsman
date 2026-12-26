import sys,re,difflib,subprocess,numpy as np
from faster_whisper import WhisperModel
m=WhisperModel('small.en',compute_type='int8',cpu_threads=2);T=re.findall(r"[a-z']+",open(sys.argv[1]).read().lower())
for f in sys.argv[2:]:
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32)
    H=re.findall(r"[a-z']+",' '.join(s.text for s in m.transcribe(x,beam_size=1)[0]).lower())
    print(f[-14:],[(' '.join(T[a:b]),' '.join(H[c:d])) for o,a,b,c,d in difflib.SequenceMatcher(None,T,H,autojunk=False).get_opcodes() if o!='equal'])
