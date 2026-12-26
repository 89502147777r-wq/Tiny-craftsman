# Reading with an instruction for every line (tense, loud, cheerful): python voice-read2.py <model dir> <delivery.json> <out dir> <k> <n> <threads> [lines 4,8]
# model: Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice (the 0.6B one ignores instructions). delivery.json: [[text, instruction], ...], a sample is src/shorts/kittens/delivery.json.
# k of n: run n copies side by side, k = 0..n-1. SEED=7 gives another reading. -> 01.wav, 02.wav ...; then narrate.py timbre, voice-join2.py
import json,torch,sys,os,soundfile as sf
from qwen_tts import Qwen3TTSModel
if __name__=='__main__':
    MD,TX,out,k,n,TH=sys.argv[1:4]+[int(x) for x in sys.argv[4:7]];L=json.load(open(TX));torch.set_num_threads(TH);os.makedirs(out,exist_ok=True)
    pick=[int(x) for x in sys.argv[7].split(',')] if len(sys.argv)>7 else range(1,len(L)+1);SEED=int(os.environ.get('SEED','5'))
    m=Qwen3TTSModel.from_pretrained(MD,device_map='cpu',dtype=torch.bfloat16)
    import time
    for i in list(pick)[k::n]:
        t,ins=L[i-1];f=f'{out}/{i:02d}.wav'
        if os.path.exists(f):continue
        N=len(t.split());best=None
        for s in range(3):
            torch.manual_seed(SEED+s);t0=time.time();w,r=m.generate_custom_voice(text=t,language='English',speaker='Ryan',instruct=ins,max_new_tokens=int(12.5*(N/1.4+2)));d=len(w[0])/r
            if best is None or d<best[0]:best=(d,w[0])
            if d<=N/1.6+1.2:break
        sf.write(f,best[1],r);print(i,round(best[0],1),'s',round(time.time()-t0),'cpu s',flush=True)
